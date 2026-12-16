# Card Diagram: Design and Implementation

The base series of the package ([README](README.md)), in `comp-mdx/card-diagram/`. It defines a shared data format for diagrams made of nodes and connections, the canvas that draws it (React Flow), the generic cards, the visual editor of the format with the history of its draft, and the **node registry**: the list of node kinds a diagram component can draw and create, through which every other series plugs its own cards into the same engine. `CardDiagram` is the diagram of this series; the Power Platform series makes `DiagramER` and its siblings from the same engine with another registry ([Power Platform](power-platform.md)). This document is the introduction to the design and the implementation; the standards and checklists for building on the engine (a kind, a series, a command of the editor) are in [card-diagram.md](card-diagram.md) beside it.

The editor (`DiagramVisualEdit`, [Card Editing](#card-editing)) edits cells, rows, columns, handles, connections and positions in place, with an edit card beside the selection, and every change can be undone and redone within the session ([History](#history)); the source editor remains available. What every block-like component of the page must do, which the diagrams follow, is in [Block-like MDX components](../../../main/doc_page_impl_mdx_comp_block.md). For the surrounding system, see [component registration](../../../main/doc_page_impl_mdx_comp.md), [document editing](../../../main/doc_page_impl_edit.md#component-edit-mode), and [asset storage](../../../main/doc_page_impl_asset.md).

## Core Model

```text
diagram
	nodes          what appears on the canvas, and where
		renderer     which component draws this node
		data         the content that component understands
		handles      named connection points on the node or its parts
	connections    lines between two named handles
	defaults       shared layout and line settings
  viewport       canvas size, view, pan range, zoom limits, and minimap
  select         what may be selected while editing, how many at once, by which gesture (#selecting)

a node may also hold others: in place (contain: a container), around them (around: a background),
or as a group (group: what it holds, each keeping its place: #groups)

example:  [source table: email] --> [normalize text] --> [target table: email]
```

A **node** is a visual object, not necessarily a table. Its kind (from the node registry of the component) or a registered component owns its content; the diagram owns movement, resizing, handles, and connections. A **handle** is a connection point with a stable identity. An **anchor** is the part of the rendered node that a handle follows, such as a table row. A **connection** names handles, not screen coordinates.

The authored YAML is the source of truth. During editing, a draft of that same model is the source of truth. React Flow nodes, edges, DOM measurements, selection, and hover state are derived runtime data; they are not another saved copy of the model.

## Node Registries

Which node types a diagram understands is not global: it is the **node registry** of its component type, fixed in code (`node-registry.js`). A registry is a list of **node kinds**; a kind is everything the engine needs to know about one `renderer.type`:

```text
node kind
  type        the renderer type authored in renderer: { type }
  contract    normalize its data, list its anchors, default size     (the diagram trusts these)
  schema      rows, fields and properties of the card                (the editor works from these)
  Card        the component drawing it
  create      label, icon, keywords, a starting node                 (an entry of the create panel)

registry = nodeRegistryBuild({ id, kindList, cardLegacyConvert? })
  -> kindByType, createEntryList (the kinds with a create entry, then a connection)
```

```text
CardDiagram            registry card-diagram      table, operator, card-note, card-brief, card-icon ...
DiagramER              registry power-platform    table, operator, card-note, card-brief, card-icon ..., dataverse-table, dataverse-choice,
DiagramPowerAutomate     (one registry for the      power-automate, business-rule
DiagramBusinessRule       three: one diagram may mix them)
                        plus operator-abandon, operator-text, operator-mapping
DiagramDataverseEntity registry dataverse-entity  dataverse-table   (a standalone card)
```

The design rules:

- **One registry per component type.** A series builds its registry from its own kinds and, usually, the generic kinds of this series (`cardDiagramNodeKindList`), and binds it to its components with `cardDiagramCompCreate(registry, name)` (a canvas) or `cardStandaloneCompCreate(registry, name, title)` (one card). A diagram therefore never offers the cards of an unrelated series: an AWS diagram does not create Power Platform cards. Importing kinds from another registry by configuration is left for later; today a combination is a registry written in code.
- **The registry decides reading as well as creating.** A node whose type its registry does not know is an error naming the types it does know, never a guess: a `dataverse-table` node in a `CardDiagram` does not render as a Dataverse card.
- **The engine knows no series.** The canvas, the stores, the edit card and the path read every kind-specific fact (contract, schema, card, create entry) from the registry they are given (`DiagramERStore`, `DiagramEditStore` and the render context hold it). Adding a series adds a folder; it does not change this one.
- **Registered components stay open to every diagram.** A node drawn by a component of the page (`renderer: { component }`, placement `visualizationNode`) is not a kind: it is resolved through the component registry, in any diagram ([Internal and Registered Renderers](#internal-and-registered-renderers)).

A new card-like kind is usually a schema over one of the generic cards of this series, plus the small variant drawing it, as the Dataverse and resource cards are ([The Table Card](#the-table-card)).

### Features

A registry also lists the **features** of its diagrams (`nodeRegistryBuild({ featureList })`). A feature is a layer over a diagram that the engine reaches only through hooks, never by name: it owns one section of the data, may place nodes, and may join the visual editor. The [parametric canvas](card-diagram-parametric-canvas.md) is one.

```text
feature
  id, dataKey        what a viewport names to offer it for editing; the top-level key of a diagram it owns
  graphResolve(value, graph) -> { data?, nodeList?, placer? }
                     called by diagramNormalize after the nodes and the connections are read. It throws for
                     what it refuses, as every validation does. data: kept as graph.featureById[id];
                     nodeList: nodes it derives (isDerived: drawn like any node, nobody's to edit);
                     placer: places nodes by rules of its own
  ReadLayer          a component, { canvasStore }: what it draws over the canvas while the diagram is read,
                     and while it is edited where its session is not on (the session then draws its own)
  editCreate(...)    a session of the visual editor, which the editor asks before it acts by default
  configDefineList   component config keys its diagram components declare for it
  kindList           kinds it brings: kinds of every registry listing it, after the registry's own
  apiListBuild({ changeApi, readApi })   apis of the diagram components listing it (DiagramApiList.js)
```

- **A placer** (`graph.layout.placerList`) is asked by `diagramPlacesGet` each time the nodes of a diagram are placed, with their sizes as drawn, so again with every measurement, as a background drawn `around` other nodes is. A node it places has no place in the automatic layout, and its own `position` is not read. While such a node is dragged the canvas hands the placer where the pointer has it (`DiagramERStore.placeOverride`), so what follows it follows it frame by frame; what the placer answers is kept (`DiagramERStore.placed`) for whoever draws over the canvas.
- **Data and editing are told apart.** The section of a feature is read wherever the registry has the feature, so a diagram is drawn the same everywhere, and what the feature draws over a canvas being read is its `ReadLayer` (the parametric canvas: the frames of its layouts). Its editing layer is offered only in a viewport that names it: `viewport.featureList` of the diagram, or `config.featureList` from a host (a block of scenes names it for all its scenes, a scene edited in place in `edit.featureList`: [card-diagram-flexible-switch.md](card-diagram-flexible-switch.md#editing-a-block-of-scenes)).
- **Kinds and apis of a feature.** What a feature draws with is kinds like any other (`kindList`), so a diagram of a registry with the feature reads them, its create panel offers them, and a registry built again from another's kinds (the switch layer) holds each once. Its apis are built on the two helpers of the engine: a change goes through `changeApply` on the draft of an open session or the data of the block, as every api of a diagram does.
- **A session** may take a drop of a node, a click on the empty canvas and a key, add actions to the create panel (also for a thing right-clicked: the panel then lists what can be done with it and nothing to add; a session builds its actions for the target it is given, `target.kind`), say what words typed in the create panel make (`createTextGet`: the panel lists them first), add sections to the edit card of a node or of a line, answer the whole edit card of a node while the node is in a mode of the session's own (`cardModelGet`: its tabs, segments and items then say what a click opens, `open`), say which of the axes of a node its resize handles leave alone (`nodeResizeAxisListGet`: a size the feature decides), show an edit card for a focus of its own, keep a drag on the empty canvas for itself (`paneDragIsOwn`: a tool armed, so no box of selection starts), bring a tab to [the panel](#the-panel) under the canvas (`panelTabGet`), take something dragged from outside onto the canvas (`dropAccept`, `drop`: a row of a tree of the panel), be given the editor for what it is asked from outside it (`editorAttach`), and draw over the canvas. The whole list is in `DiagramVisualEdit.jsx`. The switch layer is a feature of this kind too, with an editing session and no data of its own ([card-diagram-flexible-switch.md](card-diagram-flexible-switch.md#the-switch-layer-in-the-editor)).

## Example

This diagram connects a source column to an operator and then to a target column. `dataverse-table` is a kind of the Power Platform registry (the diagram is a `DiagramER`); `migration/NormalizeText` names a component in the unified registry.

```yaml
version: 1
defaults:
  layout:
    type: grid
    columns: 2
    gap: { x: 110, y: 60 }
  connection:
    renderer: { type: smoothstep }
    style: { stroke: "#64748b", strokeWidth: 1.5 }
    markerEnd: arrowClosed
viewport:
  size: { width: auto, height: 620 }
  view: { x: 0, y: 0, zoom: 0.8 }
  range: auto
  zoom: { min: 0.15, max: 2.5 }
  isMiniMapVisible: false
nodes:
  - id: source
    renderer: { type: dataverse-table }
    position: { x: 40, y: 60 }
    size: { width: 410, height: auto }
    data:
      name: Source customer
      columns:
        - { id: email, name: Email, type: Text }
    handles:
      - id: email-out
        direction: out
        anchor: { target: "column/email", side: right }
  - id: normalize
    renderer: { component: migration/NormalizeText }
    position: { x: 560, y: 80 }
    size: { width: 220, height: auto }
    data:
      label: Normalize email
      operation: trimLowercase
    handles:
      - id: input
        direction: in
        anchor: { target: body, side: left }
      - id: output
        direction: out
        anchor: { target: body, side: right }
  - id: target
    renderer: { type: dataverse-table }
    position: { x: 900, y: 60 }
    size: { width: 410, height: auto }
    data:
      name: Target customer
      columns:
        - { id: email, name: Email, type: Text }
    handles:
      - id: email-in
        direction: in
        anchor: { target: "column/email", side: left }
connections:
  - id: source-normalize
    source: { nodeId: source, handleId: email-out }
    target: { nodeId: normalize, handleId: input }
  - id: normalize-target
    source: { nodeId: normalize, handleId: output }
    target: { nodeId: target, handleId: email-in }
    renderer: { type: bezier }
    label: { text: Normalized email, position: 0.5 }
    style: { stroke: "#15803d", strokeWidth: 2 }
```

An operator describes a step in the diagram. Rendering or editing it does not execute an ETL job or modify a database.

## Nodes and Renderers

| Node field | Meaning |
| --- | --- |
| `id` | Stable ID, unique among nodes in this diagram. |
| `renderer` | Exactly one of `{ type }` for an internal renderer or `{ component }` for a registry component. Required; there is no implicit table type. |
| `data` | Renderer-specific content, such as columns, choice options, or operator settings. Defaults to an empty mapping. |
| `position` | `{ x, y }` in diagram coordinates, or `auto`. Omission means `auto`. |
| `isPositionLocked` | Optional boolean. A locked node requires an explicit position and cannot be dragged until unlocked. |
| `size` | Optional `width` and `height`, each a positive number or `auto`. Omitted dimensions mean `auto`. |
| `handles` | Explicit handle declarations. Omission means no handles, not inferred relationships. |
| `depth` | Optional number, 0 when absent: what the node is drawn over and under ([Depth](#depth)). |

IDs do not have to describe the content: short opaque IDs are valid. Renaming a label or a database logical name must not change an ID. Column and option IDs are likewise stable within their node.

### Internal and Registered Renderers

Internal renderers are the kinds of the node registry of the component ([Node Registries](#node-registries)): `table` and `operator` here, `dataverse-table`, `dataverse-choice`, `power-automate` and `business-rule` in the Power Platform series. They need not appear in the unified component registry. Styling belongs to the kind's card, not to a value of the data (a Dataverse choice draws its own header, not a column's `type: Choice` text).

`renderer.component` resolves through the existing component-name/ID rules and renders through `RegisteredComp`, using a new placement named `visualizationNode`. The registered definition must explicitly allow that placement. An unknown internal type, missing component, or incompatible placement produces an error naming the node; it must not silently become a table or load code from an arbitrary path.

A kind and a registered component provide the same node contract. The unified registry already preserves non-standard exposure metadata, so the visualization reads `expose.visualizationNode` from the resolved definition without inventing a second public registration system.

```javascript
compDefine(NormalizeText, {
	placementList: ['visualizationNode'],
	expose: {
		visualizationNode: {
			anchorListGet: (data) => [
				{ id: 'body', label: 'Operator', sideList: ['left', 'right'] },
			],
			sizeDefault: { width: 220, height: 100 },
		},
	},
})
```

`anchorListGet(data)` is a pure function that lists valid anchors before rendering. A Dataverse card exposes `body` on all four sides and `column/<columnId>` anchors on the left and right; another component may expose `input/<fieldId>` or only `body`. The diagram validates the returned IDs and sides. Optional `dataNormalize(data)` validates and normalizes renderer-specific content. A kind's `contract` has the same fields. `sizeDefault` supplies a preferred automatic width and an initial height estimate; `sizeMin` can restrict authored numeric dimensions.

`contract.outlineOf(node)` says the shape of the boundary of a node, `{ kind: rect | ellipse | polygon, pointList? }` (a box when a kind says nothing), for whoever reads points on it: the [reference points](card-diagram-parametric-canvas.md#reference-points) of the parametric canvas, which offer a round thing directions and a polygon its corners. The shape kind answers it from its `shape`.

`contract.isWidthFit` makes a kind as wide as what it holds when a node writes no width (`max-content`, on the canvas and in a static scene), as a `scene-link` is. `sizeDefault.width` is then only what is assumed until it is measured. `contract.sizeEstimate(node)` answers the height a card whose height follows its content will have, for an arranger with nothing drawn ([the estimate](card-diagram-arrange.md#the-contract)): the table cards answer it from their rows (`resourceCardHeightEstimate`, `rowCardHeightEstimate`), the note card from its text.

The renderer receives the normal `{ data, config, onEvent }` interface, with node context in `config.visualization`: `nodeId`, resolved `size`, `isEdit`, and `anchorRef(anchorId)`. It attaches that ref to the DOM element for each declared anchor. The diagram wrapper supplies the `body` anchor and draws the handles over the measured anchors. Node renderers do not create independent React Flow handles or save diagram files themselves.

**Any object as a node.** The page's `ObjectView` is such a registered renderer: a node `renderer: { component: ObjectView }` with `data: { object: '{reference}', context?: card }` is a card of any object of the [object registry](../../../main/doc_page_impl_obj.md#object-views) (a document, a section, a service instance, its config, a todo, a database), drawn by the view of the object's types, or the fallback view of every object. It exposes one `body` anchor on every side and a `sizeDefault`; the diagram knows no type and the engine nothing of objects, so a series adds no kind for them. The lines are the diagram's own data as for every node. In edit mode the create panel offers, below the kinds of the registry, the objects its text finds through the page's [object search](../../../main/doc_page_impl_obj_search.md#in-a-card-diagram) (`config.object.searchSessionGet`; the diagram's option `objectSearch: { typeList, isEnabled }` narrows it), and adds the one chosen with the generic command `nodeComponentAdd(compName, data, position, idPrefix)`: a node of a registered component, with an `in` and an `out` handle on its body, through `changeApply` like every change.

Nested components inherit the document's source/asset services. Their source and asset dependencies must also be delegated to the existing dependency collectors, so a custom node's image or linked file is retained in a deployment build.

### A component in a card

A registered renderer draws a component made to be a node. The kind `card-comp` holds **any component of the page that a document block can hold**, unchanged: the Zoom cards of [oa](../../oa/doc/meeting-zoom.md), a todo list, a code block (the component `Code`), an MDX block (`Mdx`), a spreadsheet (`ExcelUniver`). It holds one component or none (an empty card, shown with a menu to choose one).

```yaml
- id: meeting-zoom-instance-1
  renderer: { type: card-comp }
  size: { width: 240, height: auto }
  data:
    comp: MeetingZoomInstance   # the tag name, resolved as a block's
    lang: yaml                  # the text the component reads, as a block's
    raw: |
      title: Team room
      meetingId: 812 3456 7890
    props: {}                # optional: the attributes of a block
```

**The data is the node's form of a block**: what a block writes in a document (`lang` and `raw` of its comment block, `props` of its attributes) is what the node writes, so a component is drawn and edited in a card with no change. It is written in the node (inline), or the node names an asset item holding it (`lang: asset`, as a reference block of a document does): an item of the diagram's own folder, which the diagram manages, or a link to one kept elsewhere ([Cards in asset items](#cards-in-asset-items)). A diagram kept in an asset item gives a new card an item of its folder by default.

```yaml
- id: code-1                    # a code block: Code draws a fence's lines, in a fence's views
  renderer: { type: card-comp }
  size: { width: auto, height: auto }   # a tile: as wide as it (below)
  data:
    comp: Code
    lang: python
    raw: |
      def add(a, b):
          return a + b
    props: { view: icon, title: add.py }
```

| What | How |
| --- | --- |
| drawn | the page's `RegisteredComp`, placement `commentBlock`, with `{ raw, lang, propsAuthored }` of the node; in read mode and in a static scene alike; a component drawing a canvas of React Flow itself (`meta.isFlowCanvas`: `CardDiagram`, its animation and switch, the diagrams of every series) as a **tile** in the card (its icon, the title of its block (`props.title`) or else the component's name, a button opening it), its canvas in a dialog of the page (`PanelPopup`, a portal out of the node), since React Flow reads the handles of a node from everything inside it and a canvas in a card would give the card its own cards' handles. Read, a click on the tile opens it; in the editor a click selects the card, its button opens it, and an edit mode chosen in the group of the card opens it with the bar of its editor in the head of the dialog (closing the dialog ends the session) |
| offered | **a card holds what a document holds as a block**: every component the insert menu of a document makes (`editTemplateListBuild`) that can stand as a block of a document, at its top level or in the text of a list item (`compIsDocBlock`: its placements allow `commentBlock`), started as the document starts it: its comment-block form as it is; a block of a form of its own (`{ text }`: `$$` lines of math, a quote after the marker of `BlockSimple`) read as the document reads it (`cardCompDataOfBlockSource`); one naming an object (`meta.insertObjectPick`, the entry of a frontend object) after the object is picked in the panel (its objects searched, a new one of each type the page creates); one whose data is an asset item with its item (`CardCompAsset.js`). Nothing is left out: no component opts out (`meta.isNotInNode` is refused at registration), and `CardCompEntry.test.js` checks every component of the repository (built-in, every package, every doc page) and every slash action putting a block. And the **blocks** the page's slash actions put at the caret of a document ([below](#blocks-of-a-document)) |
| created | in the create panel's slash mode, `/card-comp/` and then the slash of a document ([below](#blocks-of-a-document)); words typed without `/` list the components below the kinds, by their label and their names, as the insert menu of a document finds them (a spreadsheet so), and what a slash action puts when no component entry starts it (`code` finds the **Code block** of `/code`); `DiagramEditStore.nodeCompAdd`. The kind itself (**Component**, `/card-comp` Enter) makes an empty card |
| chosen | **once**: a searchable menu in an empty card (`nodeCompChoose`, the component's default source; an asset-only one gets its item first), and in a card whose component the page lacks. A card holding a component keeps it: its data is that component's, and a card of another component is a card of its own (a family's kinds are switched in the edit card, below). The group over the card selected offers its edit modes and its views, never another component |
| its size | the text of the cards around (`--doc-card-font-size` on the card): a component sized in em takes it, as the Zoom cards do (`font-size: var(--doc-card-font-size, 0.875em)`), and is drawn at the scale of a note, not of a document |
| its box | one of four [size modes](#the-selection-and-resizing) (`CARD_COMP_SIZE_MODE_LIST`), read from its size: *Its own size* (`fit`, no size: the component's natural size, the kind `isWidthFit`), *A width, its height follows* (`wrap`, a width alone: a new card, 240 wide, or what the component says, `expose.nodeSizeDefault: { width }`, a spreadsheet 480), *A height, its width follows* (`tall`, a height alone), *A width and a height* (`box`). Chosen in the edit card (**Size** › **Box**, with the width and the height its mode gives) and resized by the handles of the axes it gives; a handle of an axis it follows what it holds in gives it a size when dragged (a card whose height follows: a corner or its bottom bar dragged, its height given), a double click on a bar lets its size go ([Resizing](#resizing)); a component drawn as one box is at least as high as a box given (a code block of that height); a block in a view drawing a tile is as wide as the tile (its own size, or a height alone) |
| beyond its box | the component is drawn in the card's body (`.doc-card-comp-body`); with an axis given, what it draws beyond the box is cut, and **scrolls** when it is more than a few pixels, by the rule of [the box of a node](#the-box-of-a-node) (`nodeOverflowWatch` on the body). The wheel over a body that can still scroll scrolls it, the end of that gesture stopping there, a pinch zooming ([The wheel over a canvas](card-diagram.md#the-wheel-over-a-canvas): `useScrollWheelTake`); a pointer on its scrollbar (the strip along a scrolling edge, which an overlay scrollbar takes no room for) neither moves the card nor pans the canvas, and its click clicks nothing under it (`useScrollbarPointerKeep`). What floats over the card (its group, the bar of an edit mode) stands outside the body, never cut. A component scrolling a part of itself (the lines of a code block) does so as in a document |
| its view | a component drawing its blocks in views (`expose.blockViewList`: `Code` card, plain, icon; `Mdx` icon, card) has its **own** view: `view` of its props, as `view=` on the marker of a block, written in its edit card (**View**, Default removing it). A view marked `isTile` (the icons) makes the card as wide as the tile, another one gives it its 240 again (`DiagramEditStore.nodeCompViewSet`, one step). **Its reader may see it in another** ([The view a reader sees a card in](#the-view-a-reader-sees-a-card-in)) |
| its place | `config.place: 'card'` (`CARD_COMP_PLACE`): the block is the whole of a card, its box the card's, as a document says `listItem` or `inListItem` of a block in a list; and `config.boxGiven: { width, height }`, which axes of that box are given (its size mode). A component may draw itself for them: `Code` has no margins of a block there, its line numbers by `CodeBlockLineNumbersInCard`, and fills a height given, its lines scrolling inside it, in whatever shape the card has |
| the node it is in | `config.nodeId`: the id of the node of the diagram holding it, for what a component asks its holder about its card (an application answering what is joined to the card by its lines); none in a block of a document |
| the document it is in | the card: `config.docState` is handed by the card. While the diagram is edited it is the card's own, edited and writable into the draft (not where the structure is given); while the diagram is read it is the page's, and what the component writes (its data, `dataReplaceRequest`; the props of its block, `blockPropSetRequest`) goes into the block of the diagram, as a block of a document writes itself in reading mode (`readChangeWrite` of the canvas: the command of the edit store applied to the diagram's text, which its block writes; one write of the page, in its history). A diagram drawn by something that writes no block (a host without one) refuses, with the reason |
| edited in place | a component with an edit mode offered in place (`isInPlace` of the mode, [Component edit mode](../../../main/doc_page_impl_edit.md#component-edit-mode)) is drawn in it while the diagram is edited, `config.edit.isInPlace`: a click on a value types it where it stands, a value not written yet is added on the card (its `+`), one is removed there (kept empty, its right-click menu), a value with no place of its own is typed at what stands for it (the Join of a Zoom card: a field floating under it), each value reported written into the draft at once, a step of its own ([Editability](../../../main/doc_page_impl_edit.md#editability-everything-a-reader-sees-is-edited-where-it-stands): the component does it all, the card only gives the place). No session, no bar of its own; an undo changes its data under it, which it reads anew (the Zoom cards: *Fields*). `config.edit.isSelected` says whether its card is the one selected: what the component floats for itself as a whole (its `+`) is shown on that card, outside it, and on another only while the pointer is on it or a value of it is open; nothing it floats covers the words of a card ([Diagram design](../../../main/diagram-design-design.md)) |
| edited in a mode | the card selected shows a floating group (`EditButtonGroup`) with a button per other edit mode of its component; a **double click** on the component opens its default mode (not one kept open in place), as a click enters a block of a document. One chosen draws the component with `config.isEdit` and `config.edit`, as a block in a document is, its own bar in a floating area over the card (`DocEditBlockFloatContext`, as wide as the bar, never cut to the card's width) |
| its kind | for a component of a family (`expose.meta.family`: Meeting › Instance › Zoom), the edit card **leads** with **Kind** (a section `isLead` comes first): one choice per level under the root, its siblings there; one chosen switches the card to that component, its data kept (`store.nodeCompSwitch`; `editor.compFamilyListGet()`: the components of the page in a family, offered). A tag of before (`meta.isListed: false`) says so and offers its new one (**Use …**). ([A family of components](../../../main/doc_page_impl_mdx_comp.md#a-family-of-components)) |
| its values | a second way only: the edit card's section named after the component, a field per value, when the component offers its data value by value (`expose.dataFields`: `fieldList`, `valueListGet`, `rawWithValue`; `CardCompData.js: cardCompSectionListBuild`); the editor resolves the component (`editor.compDefinitionGet`). The card itself is where values are added, changed and removed (above) |
| its entries | a second way only, for a component whose data is entries in an order of its own (`dataFields.entries`: a card of oa, [A card is its entries](../../oa/doc/README.md#a-card-is-its-entries)): the section **Entries**, one field each in their order, **dragged to another place** (a section with `reorder.move(from, to)`: the PropEditor's drag handle before each; the plain form, up and down), taken away by the button beside it (`property.remove`), **Add an entry** at its end; each a step |
| its text | the edit card's section **Its data** (**Its data as text** beside its values): `raw` as a text |
| a component the page lacks | a notice in the card at its size (*No component X on this page*), the data kept, the menu offering another one in the editor; never the page's error box at the size of a document |

**While a component is edited** (`DiagramEditStore.compEdit`), the card takes the pointer and the keys (`nodrag nopan nowheel`), and its reports are answered by the card, never by the document around the diagram (the block context is cut). **What the component reports is its draft, kept by the session and not by the diagram**, as a document keeps the draft of a block being edited: the diagram, and whatever holds it (a host writing every change at once), sees the data change once, when the session ends, never at every key typed:

- `editDraftChange { raw, lang?, props? }` is kept as the draft of the session (`compEditDraftSet`; `compEditIsDirty` says whether it differs from what the card holds); nothing is written;
- `editSubmitRequest` (Save, with the last report or none) ends the session: the draft written into the diagram as one step (`compEditEnd(change)`: `nodeCompDataSet`, or `nodeCompAssetDataSet` for the item a managed card names); the diagram is still saved by its own **Save**;
- leaving the card (another selected, the canvas clicked) ends the session the same way, its draft written, as a block of a document is saved when it is left; so does the diagram's own Save, and a leave of the diagram's session in its document (`submitPrepareSet` of the editor: the draft written, then reported);
- `editCancelRequest` drops the draft and puts back what the card held when the session began, leaving no step; an undo ends the session, dropping its draft;
- `dataReplaceRequest` (a component writing its own data, like a checkbox, or the lines of `Code` saved in their dialog with their language) and `blockPropSetRequest` (the props of its block: the title of an MDX block) are one step in the editor, a write of the diagram's block in read mode (above);
- any other report of the edit domain is refused.

#### Blocks of a document

What the slash mode of a document puts at the caret as a block is put in a card with the same words: in the create panel, `/card-comp` (the kind **Component**) opens a [scope](../../../main/doc_page_impl_edit_slash.md#scopes) of the page's slash actions that put a block (an action declaring `block`: `/code`, `/mdx`, the components' `/meeting-zoom-instance`), and what follows `/card-comp/` is typed as in a document, read by the same grammar and menu:

<!--renderComp=DiagramText-->
```text
document                         card diagram (create panel)
/code                            /card-comp/code              the view of the place (card)
/code icon                       /card-comp/code icon         a chip of the row, or Tab, as well
/mdx card                        /card-comp/mdx card
/math                            /card-comp/math              a formula among words there, a block of math here
/meeting-zoom-instance           /card-comp/meeting-zoom-instance
                                 /card-comp  Enter            an empty card
```

The block an action answers (`slashEffect.block`) is taken by the panel's field (`onBlockInsert`) and becomes the data of a card (`CardCompData.js: cardCompDataOfBlockSource`): a component block (its marker and its block) gives its component, its props and its data, as the document hands them to it (a fenced block its lines and language, a block of another form its text); a block of a form of its own is the data of the component of the page that reads it (`expose.blockTextRead`, `cardCompBlockReaderListBuild`): a fenced code block gives `Code`, with the lines, their language, and the view and title of its info string; `$$` lines give `MathBlock`, its formula. The panel's slash context says it takes a block alone (`context.isBlockOnly`), so an action putting something else in a text answers a block here (`/math`: a block of math). What the slash of a document does not offer is not offered here either: an asset-only component (a spreadsheet) is put by the insert menu of a document, and in the panel found by its words.

| the block | in a card |
| --- | --- |
| a code block (`Code`) | card and plain: the lines as a fence draws them, numbered (`CodeBlockLineNumbersInCard`, on by default; a block's `lineNumbers: false` says otherwise); icon: the tile, its lines in their dialog (View, and Edit while the diagram is edited: Save writes them, and their language, into the card, `dataReplaceRequest`). Its mode **Lines** (the pencil of the group over the card, or a double click on the lines) types them **where they stand**, in the code editor at the place of the lines, the language and *Not saved* / *No changes* with Save and Cancel in its bar, the draft kept by the session until Save or the card left (in the icon view, a tile, the dialog in Edit); its mode **Lines in a dialog** opens that dialog in Edit whatever the view, closing it ends the mode. Its lines are typed in the edit card too (**Its data**), its view in the menu over it |
| an MDX block (`Mdx`) | card: the document drawn in the card; icon: the tile, its document in the popup. The popup edits it as in a document (its blocks entered, its toolbars, its slash mode): the block holds its document for the edit layer, written as its data ([Held by another component](../../../main/doc_page_impl_mdx_embed.md#held-by-another-component)). The page has one edit session, so entering a block in the popup leaves the editor of the diagram (its draft saved), and each edit is a write of the diagram's block, undone in the popup as an MDX block's. Its text is typed in the edit card too (**Its data**) |
| a block of math (`MathBlock`) | the formula drawn by KaTeX on a light surface; in the editor its mode **Formula** is kept open in place: a click types its LaTeX in the field below it (out of the flow, nothing moves), drawn again as it is typed; Ctrl/⌘ + Enter or a click elsewhere keeps it (one step), Escape gives it up ([A block of math as data](../../../built-in/comp-mdx/math/comp_math.md#a-block-of-math-as-data)) |

#### The view a reader sees a card in

A card whose component draws its blocks in views has **its own view** (`view=` of its props, the author's, written) and **the view its reader sees it in**, which is its own until the reader chooses another. The two are kept apart as a document keeps the view of a block apart from the reader's view mode: a reader opening an icon to read its lines here, or folding long lines into an icon to see the canvas around them, changes nothing of the card.

<!--renderComp=DiagramText-->
```text
the card selected (editor)                     read (the pointer on the card)
[✎] [⤢] [Icon · only here ▾] [Keep this view]           [Card · only here ▾]
     │                     └ written into the card: its own view (one step)
     └ the views of its component, the one seen here first: chosen, seen here at once
```

- **Seen here**: the menu of views over the card (its group while the diagram is edited; while it is read, over its top edge while the pointer is on it, and all the while it is seen in another view than its own) shows the view seen and offers the others; one chosen is drawn at once, kept by the canvas for the session (`DiagramERStore.compViewShownById`, `compViewShownSet(nodeId, view, { width })`), never written: not in the draft, not in the document, not in what a host keeps. The menu then names the two (*Icon · only here*, *Card · its own*); choosing its own again ends it.
- **Its box follows the view seen**: a tile is as wide as itself; lines seen where its own view is a tile take the width of a card (240). The canvas draws the node with that width (`nodeOfViewShown`), as it does a height a reader sees at full height: nothing of the node's size is written.
- **Keep this view** (the editor, where the card can be written): the view seen made its own (`nodeCompViewSet`, one step, its width with it), and the reader's choice ends.
- A canvas that keeps no reader's choice (none answering `compViewShownSet`) offers the view as before: the menu writes it.

#### Cards in asset items

<a id="data-in-an-asset-item"></a>The data of a card is written in the diagram (**inline**), or is an **asset item** the card names (`CardCompAssetHome.js`). A diagram kept in an item **fully manages** the items of its cards: each names the diagram as its `manager`, the asset layer's relation ([Managed items](../../../main/doc_page_impl_asset.md#managed-items)), which alone says which items are the diagram's. The card holds the same reference either way:

```yaml
# the card, in the diagram                    # item.yaml of its data
data:                                          itemId: w6x01
  comp: MathBlock                              component: { name: MathBlock }
  lang: asset                                  manager:
  raw: |                                         ref: asset:local/w6abc   # the diagram's item
    store: local                                 role: card
    itemId: w6x01
```

By convention the items lie with the diagram in a folder of its own, which decides nothing (an item moved out stays the diagram's; one dropped in without a manager is not):

<!--renderComp=DiagramText-->
```text
.doc-page/asset/
└── card-diagram-w6abc/            the folder of the diagram, by convention (assetManage.folderPrefix + its item id)
    ├── w6abc--support case/       the diagram itself
    ├── w6x01/                     the data of a card (manager: asset:local/w6abc, role card)
    └── w6x02/
```

| a card | its data | in the editor | read |
| --- | --- | --- | --- |
| inline | in the card (`lang`, `raw`) | edited in the draft | as it is |
| managed | an item naming the diagram as its manager | what its component writes is kept in the draft (`assetPending: { lang, raw }`) and drawn from there; the diagram's **Save** writes it into the item | the item; what a reader's component writes (a checkbox) goes into the item at once |
| link | an item kept elsewhere (another diagram's, a document's) | shown, never changed here (no edit mode, no value typed: *changed where it is kept*); **Copy it into this diagram** makes it the diagram's own | the item; once it cannot be read (deleted, missing), the **copy** the card keeps (`cache: { lang, versionId, raw }`, taken anew on each Save), marked *Item gone: last copy* |

**Only a diagram kept in an asset item manages items**: an item is what a manager is named by. A diagram written in its document holds its cards inline, and says why where a choice would make an item (the bar, the action of the edit card, a spreadsheet made). A host that keeps no asset items at all (no `assetHome`: an app whose drawings hold their cards themselves) has no choice to offer: the bar draws nothing for it, and the edit card of the diagram only says that its cards hold their data in the diagram. The diagram components declare the relation (`meta.assetManage: { role: card, folderPrefix: card-diagram- }`, [Metadata](../../../main/doc_page_impl_mdx_comp.md#metadata-meta)): a card's item is made naming the diagram, role `card`, and put in the diagram's folder; a diagram moved into the store (the `to asset` button of its block) gets that folder at once, and an existing diagram item not in one is moved into it the first time a card gets an item (`itemMove`; references name it by id, nothing else changes). A diagram that is the asset of a frontend object makes no items for its cards yet (the object's layer owns that folder), and says so.

**The diagram says where a new card's data goes**: `cardData: asset` (the default, written as nothing) or `cardData: inline`, at the top of its text. It is chosen in the bar of the editor (**New cards**, beside **Save to**: *Asset items*, *In the diagram*; where the diagram can manage no items, *Asset items (not here)* and why under the pointer), and in the card of the diagram itself, which the panel under the canvas shows when nothing is selected (where its data lies, its cards counted by how they hold theirs).

**While the diagram is edited, the editor writes no item**: a card to become an item carries `assetPending: create`, a managed card's change `assetPending: { lang, raw }`; both are in the draft, so undo, redo and Cancel take them like any change. **Save** writes the items first (`cardAssetSaveApply`): an item made for each card waiting, naming the diagram as its manager (put in its folder, made when missing), each managed change written by the item's save mode (a reference naming a version follows the head again), each link's copy taken anew; then the diagram without the key. A failure stops there, the diagram not written, the reason beside Save. A diagram saved into its document (**Save to: Inline YAML**) makes no item: its waiting cards stay inline.

| where | what |
| --- | --- |
| a new card (the create panel, the chooser of an empty card, one let go by a holder) | waits to be an item when the diagram says asset and can manage items |
| the edit card, **Its data** | inline: the text, **Move into an asset item** (greyed with the reason where the diagram can manage none); waiting: **Keep it inline**; managed: the item's text (written on Save); link: its reference and **Copy it into this diagram** |
| a holder (a timetable) | reads a card's data wherever it lies (`cardCompDataShownOf`): a managed card dropped on it gives its data; a managed holder keeps what it took as its item's change |
| an asset-only component (a spreadsheet) | its item is made at once, managed by the diagram (`CardCompAsset.js`); none in a diagram that can manage none: the reason is said, and to move the diagram first |
| `/object` in the create panel | the slash of a document ([Writing a reference](../../../main/doc_page_impl_obj.md#writing-a-reference)): a type, an object; an asset item made for a component (`component: { name }`) is a card of that component naming it (a link, or managed when it names this diagram as its manager); any other object a card drawn by `ObjectView` |

```yaml
- id: excel-univer-1
  renderer: { type: card-comp }
  size: { width: 480, height: auto }
  data:
    comp: ExcelUniver
    lang: asset
    raw: |
      store: local
      itemId: w6qkc4bjrrv
```

**A card naming an item is drawn one way** whatever it reads: the card reads the item itself (the asset store's `refLoad` / `refQuery`) and gives its component the data and the information a block of a reference gets (`assetInfo`, `isDraft` while a change waits, `isCopy` for a link's copy); a component drawn through two different paths would be drawn anew mid-edit.

**Traced as links** ([Usage](../../../main/doc_page_impl_asset.md#usage)): the extractor of a diagram reports every card (`cardCompNodeCollect`, shared by the diagram, its animation and its switch): an inline card's data to its component's extractor (its links, in the link index); an item a card names to `assetRefCollect`, a use of the item at the diagram's block, the card the part of it (`node:{id}`, `scene:{path}/node:{id}` in a switch), read through the diagram's own item when the diagram is one. The asset panel of the item lists it (*index.md:12 › math-1*); followed, the page goes to the block with a focus on the card (`placeReveal` with its part): the diagram brings the card to the middle of its canvas, and the page rings it (the card carries `data-doc-link-target="asset:{store}/{itemId}"`). A managed item no card names any more is an orphan of its component in the settings tab; its panel says which diagram manages it, and the diagram's panel lists what it manages. In the object registry the diagram's item contains them (`core.contains`).

The host says where the items are: the **home** (`config.assetHome`, else the page's, `diagramAssetHomeOfPage`): `isAvailable`, `reason`, `itemIdOwn`, `isManaged(itemId)` (the item names the diagram as its manager), `itemCreate({ comp, lang, text, saveMode })` (an item naming it, put in its folder), `itemWrite({ itemId, lang, text })`, `textGet(reference)`. An app keeping its drawings itself gives its own ([zatelier drawboard](@zatelier/.../zdb_impl_ui.md#the-data-of-cards)). The component knows nothing of the diagram: what it does in a document it does in a card ([zatelier drawboard](@zatelier/.../zdb_impl_ui.md#components-in-a-drawing) for the components an app offers).


#### Files on the canvas

Files are given to a diagram being edited where its canvas is empty: **pasted** while the pointer is over an empty place (an image copied, a screenshot), or **dropped** there (files of the computer). Each becomes a card holding a component of the page that holds files, its top left where the pointer is, and its files are **kept with the diagram**: items of the asset service layer, written by the diagram's Save ([Files of a component's data](../../../main/doc_page_impl_asset.md#files-of-a-components-data)).

<!--renderComp=DiagramText-->
```text
paste / drop on the empty pane          (DiagramVisualEdit.jsx: not in a field, a dialog, over a card)
  └─ CardCompFileTake.js
       which component: of the entries a card may hold (CardCompEntry.js), those declaring
       expose.fileTake { typeList, isMany, sourceOf }
         one file        the closest one holding one file (its type, then its family image/*, then any)
         several files   one holding many taking them all (images: a grid of images), else a card each
       each file held by the page (asset-pending:…), the card's data sourceOf(those paths), the card
       made as any new card (an item of the diagram on Save: assetPending: create), one step
Save (cardAssetSaveApply)
  ├─ a new card            home.itemCreate({ …, fileList }): its files items it manages (role file),
  │                        its data naming them asset:local/{itemId} and depending on them
  ├─ a managed card        home.itemWrite({ …, fileList }): the same, managed by its item
  └─ an inline card        home.fileCreate(file) each: items the diagram manages; the card names them
```

- **Which component is the page's, never the framework's**: the framework reads `expose.fileTake` alone (an image is an `Image`, two are an `ImageGrid`, a PDF a `FileDownload`, an image and a PDF a `FileGrid`, as the built-in media components declare). A file nothing takes is left out and said beside Save.
- **A card's component is given files too**: in the editor a card answers its component's `fileCreateRequest` (an image pasted over an `Image` card, files dropped on a grid) with a pending path, `config.fileKeep` telling the component it may (`CardComp.jsx`); the component writes its data as it does in a document, into the draft. While the diagram is read, a card keeps no files.
- **Nothing is written before Save**: a pasted file is held by the page, never in the draft (a draft is text kept at every step of the history); Cancel and undo leave nothing behind. Save writes the files before the item of the card naming them; a file the page holds no more (the page opened again over a draft) stops the Save and says so.
- **Where files are refused, and why**: the structure given here, a diagram whose host keeps no items (written in its document: move it into an asset item first), a diagram to be saved into its document (`cardCompFileTakeReasonOf`); said beside Save.
- **A link in a card is not followed while the diagram is edited**: a click on a card selects it; a file to download, an address, is followed when the diagram is read (`CardComp.jsx`, `linkClickHold`).
- The home of a host keeping files ([above](#cards-in-asset-items)): `itemCreate` and `itemWrite` take `fileList` (`[{ path, file, name, type, size }]`: each written as an item the item written manages, its text written with their references and their dependencies), and `fileCreate({ file, name, type })` writes a file of an inline card, managed by the diagram. A doc page's (`diagramAssetHomeOfPage`) writes the bytes through its asset store (`dataBase64`), the files first under the diagram, then the card's item, then the files made the card's; the zatelier drawboard's in one request (`card/create` with `fileList`).
### A node holding others

A node may **hold** others: a weekly timetable holds meetings and courses, each a card of its own a moment before. Held, they are part of the holder's data and the two are **one node**: one box, one set of lines, one step to move. The engine knows no node that holds; a kind says so in its **contract**, and the engine asks it (`DiagramNodeTake.js`):

| contract | answers |
| --- | --- |
| `nodeTakeReasonGet({ holder, dropped, editor })` | `undefined`: it takes nothing of the sort; `''`: it takes the dropped node; a text: it would, but not this one, and why |
| `nodeTake({ holder, dropped, editor })` | the holder's data with the dropped node in it; throws what it refuses |

<!--renderComp=DiagramText-->
```text
a node dragged                              onNodeDrag: the node under the pointer
  over a holder that answers   ──►          marked on its box (data-take): green, "Let go:
                                            it takes it", or the warning color and why not
  let go there, taken          ──►  one step: the holder's data (nodeTake), the node removed,
                                            its lines detached, their ends free (standard 7)
  let go there, refused        ──►  a move, as anywhere

a held thing dragged out of its holder      the holder's card asks the editor: nodeRelease
  over a holder that takes it  ──►  one step: both holders' data
  over a holder refusing it    ──►  refused, saying why: nothing changes
  anywhere else                ──►  one step: the holder's data, a node of its own there
```

- **Dropped on a holder.** While a node is dragged (`onNodeDrag` of the canvas, `editor.nodeDrag`), the topmost node under the pointer whose kind answers is the target (`canvas.nodeIdListAt`, `nodeTakeTargetGet`); the store keeps it in the gesture (`interaction.take`) and each node reads its own mark (`nodeTakeMarkGet`, a computed per node: a drag draws only the cards it passes over). The mark is the engine's, on the box of any kind, as the frame of the selection is (`DiagramRender.jsx`, `DiagramVisualEdit.css`). Let go on a holder that takes it, `nodeTake` writes the holder's data and removes the dropped node with `nodeRemoveWrite` (its lines detached, never dropped), one step, the holder selected. Elsewhere the drop is the move it always was.
- **Let go by a holder.** What a node holds is drawn by its card, which alone knows what is under the pointer inside it: a held thing dragged out of it is its gesture. At its end the card asks `editor.nodeRelease({ nodeId, holderData, released, point, position })`: the holder's data without the thing, and the node it becomes (`released`, without id and place). The engine asks what is at the point: a holder that takes it gets it (`nodeRelease` with the taker's data, one step for both), a holder refusing it refuses the release with its reason, and anywhere else it becomes a node of its own at `position`. While it is dragged the card marks what is under the pointer the same way (`interaction` of type `holdDrag`).
- **What a release or a take is**, undone: one step of the history (`changeApply`), so Ctrl/⌘ + Z puts the node back where it was and the holder as it was. Not where the structure is given (`isStructureFixed`).

**The card holding a component.** `card-comp` answers the contract through the component registry of the page (`CardCompHold.js`): its component holds others when it exposes `hold` ([A component holding others](../../../main/doc_page_impl_mdx_comp.md#a-component-holding-others)); a card dropped on it is the block it holds (`{ comp, lang, raw, props }`, data in an asset item excepted), asked of `expose.hold.takeCheck` and written by `expose.hold.take`; the context gives the holder `compDefinitionGet` (to read what the block exposes: its time) and `packageConfigGet` (the preferences of a package, through `editor.packageConfigGet`). While the diagram is edited, `CardComp` hands its component `config.hold` (`dragMove`, `release`, `dragEnd`), and a block it lets go (`expose.hold.letGo`) becomes a `card-comp` node holding that block (`cardCompNodeOfBlock`: as wide as the component starts, an in and an out handle). The engine and the card know no holder by name: a weekly timetable taking a meeting is all the timetable's ([oa](../../oa/doc/timetable-week.md#in-a-card-diagram)).

## The words of a node

Several things of a node are grabbed or pointed at, by different parts of the framework. Each has its own word, and a word is never used for another of them, in the data, the code or the documents:

| Word | Of | Is | Written | Where |
| --- | --- | --- | --- | --- |
| **node handle** | a node | where a connection line leaves or arrives (a small square on the card) | `handles` of the node | [below](#handles-and-anchors); edited in [the mode of its handles](#the-handles-of-a-node) |
| **anchor** of a card | a node | a part of the card a node handle stands on: its body, its header, a row, its footer | `anchor: { target, side, offset }` of a handle; `contract.anchorListGet` | [below](#handles-and-anchors) |
| **anchor point**, **anchor handle** | a line | a point a line's route passes through, and how the line runs there | `route.anchorList`, `handleIn`, `handleOut` | [Connection Lines](card-diagram-connection-line.md) |
| **reference point** | a member of a parametric group | a point of it that a constraint places or measures from: its default one, or one defined by parameters on its outline (an edge, a direction, a corner, a line of a locator) | `point`, `pointParent`, `pointA`, `pointB` of a constraint; `referencePointList`, `referencePointDefault` of a member | [the parametric canvas](card-diagram-parametric-canvas.md#reference-points) |
| **origin** | a parametric group | its one free place | `root` of the group | the parametric canvas |
| **resize handle** | the node selected | a corner of the frame of the selection (both dimensions), or a bar a little outside the middle of an edge (one), dragged to change its box | nothing | [Resizing](#resizing) |

So "anchor" and "handle" alone belong to the lines; placing things by rules says "reference point" and "origin"; changing a size says "resize handle". Each is drawn its own way: a node handle a square on an edge, a resize handle a circle or a pill on the frame of the selection, a reference point a diamond.

## Handles and Anchors

```yaml
id: customer-out
direction: out
anchor:
  target: column/customer
  side: right
  offset: 0.5
```

| Handle field | Meaning |
| --- | --- |
| `id` | Stable ID, unique within its node. It does not encode side or row order. |
| `direction` | `in`, `out`, or `both`. Required. |
| `anchor.target` | Anchor ID exposed by the renderer. Defaults to `body`. |
| `anchor.side` | `left`, `right`, `top`, or `bottom`, restricted by the anchor's `sideList`. Required. |
| `anchor.offset` | Position along that side, from 0 to 1; default 0.5. Left/right run top to bottom; top/bottom run left to right. |
| `attachPolicy` | `multiple` (default) or `single`: how many connections the handle accepts. Validation rejects a second connection on a `single` handle, and the editor refuses to drop one there. |
| `isMarkerHidden` | `true`: the square of the handle is not drawn while reading; its lines still end there, at the anchor itself (the handle takes no room, so a line on the canvas and one in a drawing without a canvas end at the same point). For a line leaving something that is not a place to connect, such as the dots of rows left out. The visual editor draws it. |

A row handle stays attached to that row when its order, text, or height changes. Persist its anchor and offset, not its measured page coordinates. A renderer must attach every declared non-body anchor; a missing anchor is an actionable error, not a connection to the node's origin.

Which anchors a card offers is the decision of its kind, and the title line is **not** one of them by default: a generic `table` offers `row/<id>` and `header` only when its data sets `isHeaderHandleEnabled`; a resource card offers `header` and `property/<id>`; the Power Platform kinds are in [Power Platform](power-platform.md#anchors). A handle on `header` of a type that does not offer it is a validation error.

**A line to a table card as a whole ends at the middle of its title line.** A kind says so with `contract.anchorSideDrawn: 'header'`, as `table`, `dataverse-table` and `dataverse-choice` do: a handle on `body`, on the left or right side, at the default offset, is drawn there (`handleAnchorDrawnOf`). Only the drawing changes: the handle stays as written, so the editor and the document see `body`. A handle on the top, one with an offset of its own and one on a row stay where they are.

**A line leaving a card at its bottom leaves its footer.** Every kind with a schema (a card made of rows) gets the anchor `footer` from validation, on `left`, `right` and `bottom`, and `node.anchorBottomDrawn: 'footer'` while it is drawn detailed. A handle on `body` at the bottom is drawn on the footer at its offset (`handleAnchorDrawnOf`), so a line about the card is never read as leaving its last row. What an author writes is in [the footer](card-diagram-usage.md#lines-out-of-the-bottom-of-a-card-the-footer).

```text
cardFooterIsShown(node)    data.footer is true or a text, or a handle stands on the footer
                           (target footer, or body at the bottom): TableCard draws the strip
                           (.doc-card-footer, CARD_FOOTER_HEIGHT 23), the canvas measures the anchor
                           only then (DiagramRender), and the estimate counts it (cardHeightEstimate)
cardFooterSet(id, shown)   writes or takes away data.footer, through changeApply; data.footer is a
                           property of every card (cardFooterProperty), typed in place like a cell
```

The editor gives the footer a section of the tab of a card (Shown, Text) and its handles a section of their own; *Shown* is read-only while a handle needs the strip. A layer arranger that turns a handle to the bottom counts the card taller by the footer it makes appear (`DiagramArrangeLayers.js`).

```text
select a table row
	-> show the row's supported sides
	-> add a handle with a new ID
	-> drag from that handle to a compatible handle
	-> create a connection referencing both IDs

move an existing handle from right to left
	-> change anchor.side
	-> keep the handle ID and all connections
```

An anchor may hold multiple handles. The planned visual editor flags exact overlapping handles for the author to move using offsets; the renderer must not silently change their saved positions. New-node templates may suggest handles, but these suggestions become explicit declarations once accepted. Re-rendering must not regenerate them or undo the user's edits.

The React Flow adapter derives runtime source/target handles from `direction`. A `both` handle uses separate runtime source and target IDs mapped back to the same authored ID. Side and position are not part of those IDs. After row reordering, resizing, or an anchor change, the adapter remeasures anchors and calls React Flow's `updateNodeInternals`.

Connection creation and reconnection use the same validation: the source allows `out`, the target allows `in`, both handles exist, both ends are not the same handle, and a `single` handle has room. `both` allows either role. The core does not impose database type matching, acyclicity, or cardinality; a diagram-specific validator may add those rules. Deleting a connected handle, row, or node never leaves a reference to something gone and never discards a connection silently: a handle removed hands each of its connections to another handle of the same anchor that takes it (the one on another side first, as the left and right of a row; a handle taking one line takes one), and a connection nothing takes is **detached**, its end becoming a free end ([Connections](#connections)) placed a little away from where the handle was. A row or a node removed detaches the connections on its handles. How an author changes the handles in the editor: [The handles of a node](#the-handles-of-a-node).

## Marks

A mark is a node drawn as a shape with its name under it: the picture of a system at the level of an overview, where an s3 bucket is a tile with its icon. It is **a kind of its own**, which a series builds for what it draws so (`cardMarkKindBuild`, `CardMark.jsx`, `CardMarkData.js`), not a second way of drawing any kind: the same things drawn as cards and as marks are two views of a scene, each thing under one node id in both, and the switch moves its card into its mark, fading the one into the other as for any node whose kind changes (`nodeContentKey` of the switch layer; what an author writes: [Cards and marks](card-diagram-usage.md#cards-and-marks)). The AWS series has one, `aws-mark`, standing for a resource of any of its kinds ([Families and marks](aws.md#families-and-marks)). The base series has one for a thing of any kind, `card-mark` (below).

```text
cardMarkKindBuild({ type, label, shape?, width?, contentGet, create?, ...contract })
  shape         tile (the default) | circle | cylinder
  contentGet    (data) -> { title, text?, Icon?, iconUrl?, isIconFramed?, tone?, family? }    kept as contract.markContentGet
  ...contract   what a kind has besides: propertyList (what its edit card edits), dataNormalize, searchMatch
CardMark        draws every mark alike: the shape in the accent of its family (.doc-card-mark.is-{family})
                or its tone, the icon, the title and a small line under it
```

- **Its handles are on the node as a whole** (`body`, every side), so an arranger turns them as those of a card, and **are drawn on the shape**: a kind says where a handle on its body stands, by side (`contract.anchorBodyDrawn`, which `handleAnchorDrawnOf` reads): a mark on its shape (the anchor `mark`), at its side and offset, and at the bottom under its words (the anchor `foot`, as wide as the shape), so a line leaving downward crosses no name. The shape declares its outline (`data-anchor-outline: rect | ellipse | cylinder`), and the measurement of a handle (`handlePointMeasure`, on the canvas and in a static scene) puts the point on it: a line ends where it touches the circle, wherever its offset is (`anchorPointOnOutline`). With nothing drawn, an arranger reads the same from the contract (`anchorPointEstimate`: `anchorBodyDrawn`, then the rectangle of that anchor, `anchorRectEstimate`, and its outline, `anchorOutlineOf`).
- **The mark of the base series** (`card-mark`, `CardMark.jsx`: `cardMarkNodeKind`) is for what no series has a mark for: an app, a person, a package, a service of another vendor. `data: { title, text?, icon?, tone?, shape? }`: its icon a word of `CARD_ICON_BY_NAME`, its tone one of the seven, and its shape said **by the node** (`tile`, `circle`, `cylinder`), so one kind draws a person as a circle and a store as a cylinder; its outline is read from the data (`anchorOutlineOf`). The create panel offers it as **Mark**.
- **The look.** A tile is a white rounded square with a thin border, its icon in the accent (the look of [stack-diagram](https://github.com/caru-ini/stack-diagram), at its sizes: a shape of 60, a node 132 wide, a name of 13px under it and a small line of the service, then a little air: the handle of a line leaving downward stands under the words, not on them). `iconUrl` is an image instead of `Icon`: one that is its own tile (an official service icon of AWS, [The official icons](aws.md#the-official-icons)) is drawn alone at the size of the shape, a glyph (`isIconFramed`) inside it.
- **Sizes.** A mark takes the size it writes, else its width (`CARD_MARK_WIDTH`) and the height of a shape and two lines of words; with a written height, the shape is as large as fits above the words. The shape stands in the middle of the width, which keeps the line of a line arriving from above or below. No resize handle changes it (`resizeAxisList: []`).
- **No display of its own.** A node was once drawn as a mark by a field of its own (`display: simple`, `defaults.node.display`), whatever its kind. Such a diagram is refused with a message saying so (`diagramNormalize`), rather than drawn as cards: its marks are written as nodes of a mark kind.

<a id="the-box-of-a-node"></a>**The box of a node scrolls only what its card really holds beyond it.** A node's box (`.doc-vis-node-content`, in `DiagramRender` and `DiagramStatic`) is as large as the diagram says; what its card holds beyond it by **more than `NODE_OVERFLOW_SCROLL_MIN` (8 px)** scrolls, anything less is cut, never a scrollbar (`DiagramNodeOverflow.js`: `nodeOverflowWatch` measures the box whenever it, what it holds or the words in it change, and says `data-overflow="scroll"`; the CSS reads it). An overflow of a few pixels is no content: the hover room of a cell reaching past its words, an outline with an offset, a size rounded by the layout. On a system whose scrollbars take room (Windows) a scrollbar for it shrinks the box and makes it overflow the other way too: the title of a scene grew two scrollbars as soon as it was edited. A kind that draws beyond its box on purpose says `overflow: visible` for itself (`card-icon`, a mark, an embedded scene), which stays stronger than the rule of the box. A card holding a component is one (what floats over its top edge), and applies the same rule to its own body, on the axes its size gives ([A component in a card](#a-component-in-a-card)).

## The style of a node

What a node is filled with, and its edge, are written beside its data, as a line writes its `style.stroke`. One mechanism for every kind, so no kind has a color property of its own for its background (`DiagramNodeStyle.js`).

```text
node.style        { fill?: color, stroke?: color }      fill: its background; stroke: its edge
color             a tone (slate, blue, teal, green, amber, red, violet) | none | #rgb, #rrggbb, #rrggbbaa
contract.styleList  the keys the kind draws; a kind with a schema (drawn by the table card) draws a fill
                  unless it lists otherwise. A key the kind does not draw is refused, naming the node
nodeStyleVarsOf   the box of the node's content carries --doc-node-fill / --doc-node-stroke (every renderer:
                  the canvas, DiagramStatic, a card in a stack); a color of one's own also sets the ink
                  that reads on it (color, --color-fd-foreground, --color-fd-muted-foreground)
the card's css    background: var(--doc-node-fill, <its own look>)
```

- **A tone follows the theme**: it is drawn with the palette `--doc-vis-fill-{tone}` / `--doc-vis-stroke-{tone}` (light tints, and their dark counterparts on a dark page, `DiagramER.css`); a color of one's own is the same in both themes, and the words on it are light or dark by its luminance (`colorInkOf`). `none` is transparent: a color block filled with none is a frame.
- **Nothing leaks inward.** Every box of a node resets the variables, so a node of a scene embedded in a card never takes the fill of the card around it.
- **Tone and fill are two things.** A kind's `tone` (in its data) is its accent: a title line, an icon, an edge, the words of a block. The fill only replaces the background its css falls back to; without one, the kind looks as it always did.
- **The command** `nodeStyleSet(nodeId, key, value, { groupKey })` writes or takes away one key (an empty style goes), through `changeApply`. The edit card shows a **Style** section of a property per key, of kind `color` (`DiagramColorValue.jsx`): the look of the kind, none, the tones as they will look, and a color of one's own picked in the host's `ColorPicker` (an input of the browser where none is injected). A swatch is a step; a picking is one step however long the drag (its own `groupKey`); Escape puts back what it opened on. A line's color is the same control, with the strokes of the tones.
- **A kind that draws a fill** lists it in `styleList` (or has a schema) and uses the variable in its css; that is all. A kind whose card draws no surface of its own (a caption, a bounding box) lists none.

## Position and Size

### Explicit or Automatic

Both authored examples preserve explicit node positions: the FB diagram's `visit` is at `{ x: 560, y: 40 }`; the property sample's customer is at `{ x: 40, y: 60 }`.

The compatibility adapter in [DiagramERData.js](../comp-mdx/card-diagram/DiagramERData.js) preserves this legacy fallback, which is application code rather than a React Flow layout engine:

```text
for table at zero-based index i:
	x = (i % 2) * 520
	y = floor(i / 2) * 440
```

React Flow draws nodes at the supplied coordinates. `fitView` changes the camera to show them; it does not arrange the nodes.

The new schema uses one rule: missing `position` or `position: auto` requests layout; `{ x, y }` preserves exact finite coordinates, including negative coordinates. A partial mapping such as `{ x: 40 }`, or any other string, is an error. Positions name the node's top-left corner in diagram coordinates, independent of browser scrolling and viewport zoom.

### Around other nodes

A background (a kind with `contract.isBackground`, the `color-block`) may be placed and sized by what it holds instead of by numbers: `around: { nodeIdList, padding? }`, the padding a number or `{ top, right, bottom, left }`. Its rect is the union of the rects of those nodes **as drawn**, measured sizes included, plus its padding (`diagramPlacesGet`, which `diagramPositionsGet` answers the positions of), so a frame around cards of `height: auto` (a stack at full height, a table) grows as they do. Its own `position` and `size` are not read, and it does not move by hand. It cannot name itself, a node that does not exist, or another node drawn around others; it may name a [group](#groups), whose box it follows. The canvas (`DiagramERStore`) resolves it when the diagram is read and again with every measurement; the switch layer through `entryPositionsGet` and `nodeSizeOf`, for the canvas, the static scenes and the boxes alike.

### A container

A **container** holds other nodes **in place**: they stay nodes of the diagram, each edited, selected, connected and searched as ever, with its row in the tree of the panel, and the container lays them out. It is the other way of holding than [a node holding others](#a-node-holding-others), where what is dropped becomes data of the holder and stops being a node: the user chose that a card dropped into a container stays a card.

<!--renderComp=DiagramText-->
```text
┌ ▤ This week ───────────────── 2 ┐   a stack (card-stack): a title typed where it stands,
│ ┌───────────────────────────┐   │   the count of what it holds
│ │ 📅 Zoom meeting  Mon 10:00 │   │   the cards it holds, nodes of the diagram, one under
│ └───────────────────────────┘   │   another, each as wide as its body
│ ┌───────────────────────────┐   │
│ │ 📹 Zoom meeting            │   │
│ └───────────────────────────┘   │
└─────────────────────────────────┘
```

```yaml
- id: week
  renderer: { type: card-stack }
  position: { x: 0, y: 0 }
  size: { width: 320, height: auto }        # a size mode: here a width, its height follows
  data: { title: This week, tone: blue }     # direction: row | grid, columnCount: 3 (a grid) lay it out otherwise
  contain: { nodeIdList: [zoom-1, zoom-2] }  # what it holds, in the order it is read: their own position is not read
```

**The engine knows no container by name.** A kind is one when its contract says how it lays out what it holds (`contract.containLayoutOf(data)`: `{ direction, columnCount, inset, gap, heightEmpty }`, its layout and the room around what it holds inside its box, its title in the top inset); only such a kind may write `contain`, and it may refuse what it does not take (`contract.containReasonOf`). Validation refuses a name that is not a node, a node held by two containers (or by a container and a group), containers holding each other in a circle, a background drawn around others. Containers and groups are one tree: [Holding things](#holding-things).

**Placed by the engine** (`DiagramERData.js`: `containPlace`, in `diagramPlacesGet`, after the placers of the features and before the backgrounds drawn around others): sizes bottom-up (a container in another is sized first), places top-down. What it holds stands in **cells** after its top inset, at the gap of its kind, read in rows from left to right and the rows from the top (a node as wide as its words keeps its width):

| Layout (`direction`) | Its cells |
| --- | --- |
| one under another (`column`, the default) | one column, each **as wide as its body** |
| side by side (`row`) | one row: an equal share of a width given; with its own size, each node its own width, the container as wide as all of them |
| a grid (`grid`, `columnCount`, 2 when absent) | rows of that many cells, an equal share of a width given, else as wide as its widest node; each row as high as its highest |
| where each is put (`free`, `columnCount`) | no cells: each node stands where it was put in the body ([Laid out freely](#laid-out-freely)) |

The box of the container follows [its size mode](#size-modes):

| Mode | Its box | What it holds |
| --- | --- | --- |
| its own size (`fit`) | as wide as its widest node, as high as all of them | all shown |
| a width (`wrap`) | its width; its height follows | take its width, all shown |
| a height (`tall`), a width and a height (`box`) | given | what does not fit its body is **clipped** (the `clip-path` of their nodes, `containClipStyleOf`, so nothing of them is drawn or reached past it) and **scrolls under the wheel**: over the container or over a card it holds, the card's own scrolling first; at its end the rest of the gesture is still its own (`WHEEL_GESTURE_MS`), so the canvas neither zooms nor pans. How far it is scrolled is the reader's (`DiagramERStore.containScrollById`), never saved |

**Its reader may see a height given at its full height**: a button in its title bar (*Its height follows what it holds* / *Back to its height*, `HEIGHT_FULL_WORDS` of `DiagramNodeResize.js`, the words of the scrolling stack of the switch layer too) places it as if its height followed what it holds (`diagramPlacesGet` option `heightFullIdSet`; `DiagramERStore.containHeightFullSet`), for that reader only, never saved. It is shown where a height is given and something does not fit, or at full height; never in the editor, where the box is the author's (opening the editor ends it: `containHeightFullClear`), nor where it is drawn still. It is a way of reading, not a size mode: the four stay the only modes ([Size modes](#size-modes)).

**Drawn everywhere a diagram is.** A container reads how it was placed from the render context's `canvasStore` (`containPlaced`, and on a canvas `containScrollBy`, `containHeightFullSet`):

- a canvas (`CardDiagram.jsx`): its canvas model;
- the canvas of the switch layer (`SwitchCanvas.jsx`): the canvas model of the scene shown (`SwitchStore.flowCanvasGet`). The switch keeps its own list of nodes, so what its containers placed anew (a scroll, a full height, a card measured) is carried into it (`flowContainRefresh`, on `containPlaced`);
- a drawing without a canvas (`DiagramStatic.jsx`, a scene drawn still in the switch layer: `SwitchStatic.jsx`, inside a card or an item of a scrolling stack): what that drawing placed, read only (nothing scrolls there), its held nodes sized to their cells and cut where they do not fit (`DiagramStaticNode` `clip`). A still scene is placed as its canvas model places it (`SwitchStore.entryPlacesGet`: scrolled and at full height as there), so every drawing of a scene agrees.

A container is drawn **under what it holds and the lines**, as a background is (`DiagramDepth.js`), without being a background for arrangers. **No arranger moves what it holds**: `diagramArrangeRun` drops whatever an arranger answers for it, as for a locked card.

**Edited** (`DiagramVisualEdit.jsx`, `DiagramNodeTake.js`):

- **Into it**: a node dragged over a container marks it (the mark of a drop on a holder: *Let go: it goes in here*) and a line between its cards where it would go: across, between two cards one under another; upright, before a card side by side or in a grid (`containIndexAt(placed, point)`: before the first card standing after the point, in the order they are read). The line is drawn over every node (the viewport portal of React Flow), so the card dragged never covers it. Let go, it goes in there (`nodeContainSet(containerId, nodeId, index)`), one step. The same gesture **reorders** it among the others, and moves it from one container to another.
- **From a holder into it**: what [a node holding others](#a-node-holding-others) lets go (a meeting dragged out of a timetable) dropped on a container is a card of its own **in it**, at the place its line marks (*Let go: a card of its own in This week*); one step with the holder's data written without it (`nodeRelease(holderId, holderData, released, { containerId, index })`).
- **Out of it**: dragged out and let go elsewhere, it is a node of its own where it was dropped (`nodeContainRelease`); also by **Take out of …** of its right-click menu, and its edit card. While dragged it follows the pointer and the others keep their places.
- **Its edit card**: where it stands (*Held by "This week", 1 of 2*), *Move up*, *Move down*, *Take out*; no position to remember or lock, and no parametric group to join while held. A property of a kind shown only for some of its data says so (`isShownGet(data)`: *Columns* of a stack only for a grid).
- **Its controls**: what floats over the top edge of a selected card (the group of a card holding a component) would cover the card above it or the container's title; for a card a container holds it stands **beside the container**, at the card's top (`DiagramERStore.containHeldOf(nodeId)`: `{ containerId, besideLeft }`, one computed per node), and the card comes to the front while it is shown. A card cut by the body keeps its sides open (its `clip-path` cuts above and below only), so its handles and these controls stay drawn.
- **Brought into view**: a card selected (the canvas, the tree of the panel) or found by the search of the canvas is first scrolled into view in the containers holding it, nested ones too (`DiagramERStore.containReveal(nodeId)`: its top at the body's top when it is above or taller than the body, else its bottom at the bottom), and the camera then moves as it does for any node.
- **The container moved**: what it holds goes with it at once. **Removed**: what it held stays where it is drawn, each a node of its own; a node it held removed leaves its list.

<a id="laid-out-freely"></a>**Laid out freely** (`direction: free`). A container may leave where each card stands to its author, as a frame of a drawing does: a card dragged in stands where it is let go, and is moved inside it by dragging it there. **The position of a node a container laid out freely holds is its place in the body**, from the body's top left corner (as written: `position: { x, y }` beside `contain` of its container; the place of a node no container holds is the canvas's, as ever). The engine places it there, kept inside the width of the body and never above or left of it, so a container narrowed keeps every card in it; a card keeps a width written to it. A node with no place written (put in before the container was laid out freely, or by a host) stands where the grid of its columns (`columnCount`) would put it, so a container switched from a grid to free shows what it holds as it was until a card is moved. Its height follows the lowest card (fit, wrap); given (tall, box), what is below its body scrolls as in any container.

```yaml
- id: board
  renderer: { type: card-stack }
  size: { width: 420, height: 300 }
  data: { title: Ideas, direction: free }
  contain: { nodeIdList: [a, b] }
- id: a
  renderer: { type: card-note }
  position: { x: 24, y: 60 }      # in the body of board, from its top left corner
- id: b                           # no place: the second cell of its grid
  renderer: { type: card-note }
```

- **Let go in it** (dragged in, or moved inside it): its place is read from where it stands a frame after the drop (`containFreePlaceOf(placed, position, width)`: from the body's corner, the body scrolled as it is, inside its width) and written with it (`nodeContainSet(containerId, nodeId, index, { position })`, one step); no line marks a place, the card dragged stands where it will. Several dragged together write their places in their bodies as one step (a container moving with them carries what it holds).
- **Into a container of another layout**, or into a free one without a place, a node has its position taken away (it was a place on the canvas, or in another body): the container places it. Taken out, it is written where it is let go on the canvas (`nodeContainRelease`), as from any container.
- What a holder lets go of into it (`nodeRelease … { containerId }`) stands where it was let go in the body.
- The order of what it holds says nothing of where they stand: a node dropped goes after the others (`containIndexAt` answers the end).

<a id="the-footer-of-a-container"></a>**The footer of a container.** Every container may have one footer: a strip across the bottom of its box, under what it holds **whatever its layout** (one under another, side by side, a grid). It is part of the container contract, not of a kind (`DiagramContainFooter.js`):

```yaml
contain:
  nodeIdList: [mon, tue]
  footer: { mode: text, text: '{{icon:history}} Due Friday' }   # absent: no footer
```

- **What it shows is its mode.** The first is `text`, a message: words and icons, typed where it stands with the cell editing kit (no styles of words, as every label of a canvas). More modes are planned ([TODO](../../../main/doc_page_impl_TODO.md#container-footer-modes)); a mode is a word of `CONTAIN_FOOTER_MODE_LIST` and a drawing in `ContainFooter.jsx`, never a flag of a kind. A footer without words is still a footer, an empty strip: having none and having an empty one are two states, as for the label of a line.
- **Its room is the engine's**: validation reads it (`containFooterRead`) and the bottom inset of the layout grows by its height (`footerHeight` of the layout, 28 unless `containLayoutOf` says otherwise), so what it holds is laid out, scrolled and cut above it in every layout and size mode. The kind draws it there (`ContainFooter`), the same in every host: a canvas, the switch layer, a drawing without a canvas.
- **Edited in place** ([canvas edit in place](#working-inside-a-thing-selects-it)): a container selected without one shows **+ Footer** under the middle of its bottom edge (over the canvas, clear of the frame of what is selected), which adds an empty one and opens its words; a click on its words types them and selects the container; its right-click menu has *Add footer* or *Remove footer*. Its edit card has a section **Footer** (*Shows*: *No footer*, *A message*; *Message*). Commands: `containFooterGet`, `containFooterSet(nodeId, footer | null)`, `containFooterAdd`, `containFooterRemove`; the commands of what it holds keep it.
- **Found by a search** through its words, as the title of a stack is (`cardStackSearchMatch`).

**What every container card draws** is exported beside the stack (`CardStack.jsx`), so a container of another series, or of an application's own registry, draws only its own frame and title: `useContainWheel(rootRef, nodeId, canvasStore)` (what does not fit scrolls under the wheel), `ContainDropLine` (`{ nodeId, editor, gap }`: the line saying where a card dragged over it would go), `ContainScrollTrack` (`{ nodeId }`: the thin track of its scroll). Its card reads how it was placed from the render context (`canvasStore.containPlaced.get(nodeId)`) and takes that height.

**The stack** (`card-stack`, `CardStack.jsx`) is the container of the base series: its title a cell of the cell editing kit (words and icons, typed where it stands), a tone, a gap, its layout (*One under another*, *Side by side*, *A grid* and its *Columns*), the four size modes; the count of what it holds in its title bar; in the editor, *Drag cards here* while it is empty, and a thin track on its right edge where it scrolls. It has the look of the **scrolling stack of the switch layer** (`scene-stack`, [A scrolling stack](card-diagram-flexible-switch.md#a-scrolling-stack)), its read-only counterpart for generated scenes, which draws scenes and cards inside its own scrolling area as data of the stack.

```text
DiagramERData.js     contain read and checked (containLayoutRead, containCheck); containPlace in
                     diagramPlacesGet: positions, sizeById, containById, clipById
DiagramERStore.js    containPlaced (read by the cards), containScrollBy, containReveal, containHeldOf,
                     containHeightFullSet / Clear, the clip of a node held (containClipStyleOf)
DiagramStatic.jsx    a container drawn still: canvasStore { containPlaced }, DiagramStaticNode clip
SwitchStore.js       entryPlacesGet (scroll, full height), flowCanvasGet, flowContainRefresh;
                     SwitchCanvas.jsx gives canvasStore, SwitchStatic.jsx what a still scene placed
DiagramEditStore     nodeContainSet, nodeContainRelease, containerOfGet, containerNameGet,
                     nodeContainReasonGet; nodeRelease into a container; nodeRemoveWrite keeps
                     containers right
DiagramNodeTake.js   a container answers a drop (isContain); the editor says where (containIndexAt)
DiagramContainFooter.js  its footer: modes, read and written; ContainFooter.jsx draws it (+ Footer)
CardStack.jsx        the stack; card-diagram-node-registry.js: cardStackNodeKind
```

### Groups

A **group** holds things of a diagram together by membership: each keeps its own place, the group moves them, selects them as one and names them, never lays them out (that is a [container](#a-container)) and draws nothing while it is read. It is a node of the kind `group` (`GroupCard.jsx`, base series), the things it holds named at node level, as a container's and a background's are:

```yaml
- id: ordering
  renderer: { type: group }
  data: { name: Ordering }          # typed on its chip; empty: the grey word Group
  group:
    nodeIdList: [orders, lines]     # what it holds, other groups among them
    padding: 8                      # around what it holds (a number, or top/right/bottom/left), 0 by default (its frame shown: 20 above, 12 beside and below)
    isFrameShown: true              # its frame drawn while it is read and not selected (absent: drawn only while selected)
  # a box of its own instead of the box around what it holds:
  # position: { x: 0, y: 0 }
  # size: { width: 400, height: 240 }
```

- **What it holds** is checked by the normalization (`groupCheck`): nodes of the canvas (none pinned to the viewport), each in one group at most, no group holding itself through others, no box derived from itself (a background drawn around a group that holds it); a thing held by a group is held by no container, and a group stands in a container only where it lays out freely ([Holding things](#holding-things)). A kind is a group by `contract.isGroup`; the engine reads the generic key `group`, never the kind's name, and makes a group of the kind its registry has.
- **Its box is one of two size modes** ([Size modes](#size-modes), in its own words): *Around what it holds* (`fit`: no size written, the union of their boxes as drawn with the padding, placed after them by `diagramPlacesGet`, one recursion for these and for backgrounds drawn around others, so a group in a group and a block around a group follow), nothing to resize; *A box of its own* (`box`: a place and a size written, resized by its handles as any node; what it holds may stand partly or wholly out of it, and is never resized with it). Switching writes the box as drawn (`nodeSizeModeSet`: the place too), so nothing moves.
- **Its frame, shown or not** (`isFrameShown`, its card's property *Frame*, hidden by default: `groupFrameSet`): hidden, a group is drawn only while selected; shown, a dashed frame and its name on its top edge are drawn while it is read too, with room around what it holds unless a padding is written (`GROUP_FRAME_PADDING`).
- **On the canvas.** Its box takes no pointer, read or edited, so what it holds is reached through it. Selected (alone or among many) it is framed on its box as every node, its **chip** over its top left corner (its name typed in place with the cell editing kit, how many things it holds) is what takes the pointer, and it comes over the others meanwhile. A drag of the chip moves everything in it; so does a drag of anything in it while the group is selected (`selectMoveIdSet`: React Flow's selection given to them). A thing in a group dragged alone moves the box around it at once.
- **Selecting.** A click on a thing in a group selects that thing; **Alt + click** selects what holds it (its group or its container: [Holding things](#holding-things)), and from a thing (or a group, a container) selected, one up; above the last one, the thing clicked is selected again, so Alt + clicks go round. A box of selection that takes a group takes it as one thing (what it holds is not taken besides: `selectKeyListGroupCollapse`); the tree of Structure holds a group's things under its row.
- **Commands** (one step each, `DiagramEditStore`): **Group** (Ctrl/⌘ + G, the right-click of what is selected, the card of many: `groupCreate`; what a group among them holds goes with that group, the new group goes into the deepest group holding them all, stands before the first of them among the nodes so it is drawn under them, and is selected); **Ungroup** (Ctrl/⌘ + Shift + G, its card, its right-click: `groupUngroup`; what it held takes its place in the group it was in, and is selected); **Take out of the group** (the card of a thing in it: `groupLeave`); **Select what it holds**, **Select its group**. A group around what it holds left with nothing goes, and leaves its own group, so up (`groupMembershipWrite`); one with a box of its own stays.
- **Delete** on a group takes everything in it, saying first how many things and lines (`groupRemoveWith`, one step); a group taken away by a command alone (`nodeRemoveWrite`) leaves what it held, as Ungroup does.
- **A scene from a group**, in a block of scenes: [card-diagram-flexible-switch.md](card-diagram-flexible-switch.md#a-scene-from-a-group) (`groupSubgraphGet`: what it holds and the lines between them).

A group is not a [parametric group](card-diagram-parametric-canvas.md), whose members are placed by rules from an origin: a group places nothing, and a parametric group takes no group as a member (what the group holds goes in instead). The words of that layer say *parametric group* where both are offered.

### Holding things

**A container and a group are two ways of one thing: a node holding others, in one tree.** A node is held by one holding node at most (validation: `holdCheck`): a [container](#a-container), which has a space of its own (what it holds lies in its body, laid out by it), or a [group](#groups), which has none (what it holds lies where the group lies, each where it is put). They nest: a container in a container, a group in a group, a group in a container laying out freely (`direction: free`), a container in a group. A container arranging what it holds (a column, a row, a grid) takes no group: its cells would place what the group holds, not the group.

<!--renderComp=DiagramText-->
```text
canvas                        holding tree                   space (where a node's position is read)
├─ Box  (stack, free)         Box        holds  D, Ordering   the canvas
│  ├─ D                       D                               the body of Box
│  └─ Ordering (group)        Ordering   holds  A, B          (none of its own: its box is around A, B)
│     ├─ A                    A, B                            the body of Box, through the group
│     └─ B
└─ C                          C                               the canvas
```

- **The space of a node** is the nearest container holding it, through the groups between (`diagramSpaceMapGet`, `holdSpaceGet`): its position is its place in that container's body, or on the canvas where none holds it. A container laying out freely places what lies in its body at every depth through its groups (`bodyChildListOf`), and a group in it is drawn around what it holds there after; its frame takes room of the body (the content's height and width count it) and is cut where the body scrolls, as what it holds is.
- **Side by side only.** Things chosen are put together only when they are held by the same one (all on the canvas, or all in one group, or all in one container): what a holding node among them holds goes with it and does not count (`holdChosenIdListGet`). Otherwise every command below is greyed out, saying so (`holdReasonGet`).
- **The commands** (one step each, `DiagramEditStore`, the right-click panel of what is selected or of one thing: `holdActionListGet` of `DiagramVisualEdit.jsx`, and the right-click of rows of a tree of the diagram, such as Structure):
  - **Put them into a new group** (Ctrl/⌘ + G) and **Put them into a new *container*** (one entry per container kind whose contract says how one is made of things chosen: `contract.holdNew: { label, data, idPrefix }`, its data laying out freely): `holdNew`. A group holds each where it is; a container is drawn around them, each where it was in its body (`holdPositionMapOf`: what a group among them holds is moved too). The new one stands where they were held, before the first of them among the nodes, and is selected.
  - **Add them to a group…** and **Add them to a *container*…**: the panel lists the holding nodes beside them (`holdSiblingIdListGet`), a search over their names: `holdPut`. A group holds them where they are; a container laying out freely takes them as they lie to each other, under what it holds; one arranging them takes them at its end.
- **A kind refuses what it does not take** (`contract.containReasonOf({ container, node, isGroup, isContainer })`: a reason, or `''`), read with every other reason of `nodeContainReasonGet`: a drop marked as refused, a command greyed out with that reason, a container not offered.
- **Taking out**: a thing dragged out of a container's body (or of a group in it) leaves both and stands on the canvas (`nodeContainRelease`); **Ungroup** in a container puts what the group held into the container where the group was; a group left with nothing goes, as ever.
- **A move of the tree** (`holdMoveReasonGet`, `holdMove`, the editor's `holdMoveInto`): things go under a holding node wherever they are held, or onto the canvas (held by none), what a row of a tree dropped on another asks; never into what they hold, never where a container's kind refuses them. Onto the canvas each stands where it is drawn; into a container laying out freely they stand under what it holds (a size given grows), into one arranging them before the node asked (`beforeId`) or at its end; into a group, what lies where the group lies keeps its place, the rest stands under it as they lie to each other.
- **A tree of the diagram shows the holding tree**: Structure of the parametric canvas lists each thing under the group or container holding it (`ParametricEditStore.treeIndex`); its right-click on selected rows opens the same panel, and a row dragged onto a group or a container row goes under it (onto *Free elements*: out of what holds it), with the rows selected with it. The paged tree takes a row dropped on another (`DiagramPanelTree` `itemDropReasonGet`, `onItemDrop`: the row marked as taking it or refusing it, why in its title).

### Size modes

**Every node takes its box in one of four size modes**, read from its size as written, never from a flag beside it (`DiagramNodeResize.js`):

| Mode | Written | In the words of the user | Resize handles change |
| --- | --- | --- | --- |
| `fit` | no size | free: as large as what it holds | what a listed mode would give: the axis a handle changes is given a size |
| `wrap` | a width alone | a fixed width, its height following | the width; the height too, given a size, where the kind lists `box` |
| `tall` | a height alone | a fixed height, its width following | the height; the width too, given, where the kind lists `box` |
| `box` | a width and a height | a fixed width and height | both |

**A handle gives the axis it changes, and a double click on a bar lets it go** ([Resizing](#resizing)): an axis a node's box follows what it holds in is *givable* where the kind lists the mode that has it, and a handle dragged gives it a size (a card whose height follows: a corner or the bottom bar, and it is `box`); a press that changes nothing gives nothing. A double click on a bar of an axis given lets that size go, the box following what it holds there again (`box` to `wrap` or `tall`, `wrap` or `tall` to `fit`), where the kind lists that mode (`nodeSizeModeSet`, one step). So a card is given any size on the canvas alone, and given back its own: the edit card is not needed for either.

**One system for every kind.** A kind whose box may follow what it holds or be given lists the modes it has (`contract.sizeModeList`, from these four, its first the one a node without a size takes), each in its own words if it wishes (a text: *Fits the words*; a stack: *A width, its height follows*); the edit card offers them as **Box**, with the width and the height its mode gives, and the resize handles change what its mode gives. What does not fit a box given is the kind's to show, the same way in every kind: a component in a card scrolls it, a stack scrolls what it holds. **A kind never adds a mode of its own, a flag for its height or a toggle of its own for it**; a new need is a new word for one of the four, or a change of the four for every kind. Kinds listing them: `text` (fit, wrap), `card-comp` and `card-stack` (all four). A kind listing none keeps the rule of resizing for what it is (a card as high as its content: its width; a shape: both).

### Resizing

**How a node is resized is one policy for every node of every series** (`DiagramNodeResize.js`: `nodeResizeAxisStateOf`, `nodeResizePolicyOf`), read from what the node is; the handles are drawn from it (`DiagramResizeHandles.jsx`) and whoever must keep clear of them reads it (`nodeResizeHandlePointListOf`: the origin of a group placed by rules). It stands **under two things decided before it**, never beside them:

<!--renderComp=DiagramText-->
```text
1. may it be selected?          the rule of selecting (DiagramSelect.js): a node no gesture       no handle at all
                                selects is never selected, and shows no handle; nor does one
                                of many selected, nor one whose other mode is open (its handles
                                where lines attach)
2. may the diagram change here? an editor saving, a structure given (isStructureFixed)           every handle greyed out,
                                                                                                 the reason its title
3. what of its box changes?     each axis given | givable | none (below)                         corners and bars
```

**Each axis is in one of three states**, read in this order:

| the node | width | height |
| --- | --- | --- |
| derived by a feature, drawn around others (a background), a group around what it holds, pinned to the viewport | none | none |
| a kind listing its size modes (`contract.sizeModeList`) | given where its mode has it; else **givable** where a listed mode has it (with what is given); else none | the same |
| a kind saying its axes (`contract.resizeAxisList`: `['width']` an icon, `[]` a mark) | given if listed, else none | the same |
| as wide as its words (`isWidthFit`: a label) | none | none |
| as high as its content (height `auto`: a table, a note) | given | none |
| drawn to a size (a shape, a color block) | given | given |
| any of them, where a feature placing it decides an axis (a member between two lines of a locator: the session's `nodeResizeAxisListGet`) | that axis none | the same |

*Given*: its size is written, the handles change it. *Givable*: its box follows what it holds there, and a handle dragged gives it a size (the mode becomes the one with that axis). *None*: not resized, with the reason in a reader's words (*It is as wide as its words*, *Its height follows what it holds*, *It is locked in place…*).

**The handles**, on the frame of the selection, at the size of the screen whatever the zoom (every size a multiple of a screen pixel, `--resize-px`, React Flow's own scaling off), in **a layer over every node** (`DiagramResizeLayer`: the viewport portal of React Flow, a box following the node's place and size as React Flow has them, while it is dragged or resized too): a bar outside an edge lies over the cards around it and is always taken, never under them:

<!--renderComp=DiagramText-->
```text
             ━━━                a bar: a pill 36 × 8 px outside the middle of each edge (its middle 16 px out,
      ●──────────────●          its inner side 12 px out: clear of the handle where a line attaches there), along the edge; in pairs,
      │              │          left and right the width, top and bottom the height: one dimension. Only for an
     ┃│              │┃         axis given or givable. A double click on a bar of a size given lets it go
      │              │          a corner: a circle 10 px, always four: both dimensions (the ratio of the box kept,
      ●──────────────●          Shift reshaping it freely, or the other way round: DiagramResizeCorner); one where
             ━━━                the other is not resized (it acts as the side of that axis, so the place never
                                moves along the other); greyed out where none is
```

| | cursor | title |
| --- | --- | --- |
| a corner of two axes | `nwse-resize` (top left, bottom right), `nesw-resize` (top right, bottom left) | *Drag: its width and its height (their ratio kept; Shift reshapes it)*, *…, given a size* when one is givable |
| a corner of one axis | `ew-resize`, `ns-resize` | *Drag: its width* |
| a bar | `ew-resize` (left, right), `ns-resize` (top, bottom) | *Drag: its height. Double-click: its height follows what it holds again*; givable: *Drag: give it a height (it follows what it holds now)* |
| greyed out | `not-allowed` | the reason |

- **Greyed out** is a handle that cannot act: nothing of the node is resized (four grey corners, no bar), the diagram is not changed here (every handle grey), or the node is locked in place and the handle would move its place (the left and the top bars, every corner but the bottom right one, where it changes the axis of that side): it grows from its right and bottom edges. A greyed handle starts nothing: no resize, no drag of the node, and a pointer let go elsewhere after pressing it clicks nothing there.
- **Live, or on release** (`nodeResizeModeOf`): *live*, the box follows the pointer (React Flow resizes the node as it moves, what it holds laid out again at each move); *drop*, the node is left as it is while a dashed outline of the box to be stands over it, its size said beside it (`W × H`), and the box is written once when the pointer is let go (React Flow told not to resize, `shouldResize`, what it would have made kept for the release). Which one: the component config key `DiagramResizeMode` of whoever edits (`live`, `drop`, or `auto`, the default), and under `auto` what the host chooses for the node, `config.resizeModeOf(node)` → `'live' | 'drop' | undefined`, else live. A host whose cards are heavy to lay out again, or whose every change is written somewhere at once, chooses drop for them (an application keeping code blocks in cards: their lines laid out, and written, once).
- **What is written** when the pointer goes up, as one step: the axes the handle changes (a givable one only when the drag changed it), the place only when it moved (a node placed by the layout stays so), never below the kind's minimum (`contract.sizeMin`); `editor.nodeResize` (a feature placing the node writes it its own way, else `DiagramEditStore.nodeResize`). While the drag lasts the interaction is `resize` (the edit card hides).
- **Measured again once it is over.** React Flow ends a resize by giving the node, as its measured size, the box the handle made; a box following what it holds along an axis the handle did not set (a picture's height following the width a bar gave it, a text wrapping) is drawn otherwise, and the node then draws no other box for anything to measure. So the handles ask React Flow to measure the node again two frames after the release (`useUpdateNodeInternals`), once its new box is drawn; else the layer of the handles, the ends of its lines and what takes it in would keep the box it no longer has (seen as corners and bars far from the frame of the selection).
- **The contract of a kind** says only what differs from the rule: `sizeModeList` (its size modes) or `resizeAxisList` (the axes of a kind without modes), and `sizeMin`. No flag for handles, no handle of its own: a kind never draws resize handles itself.
- **A component in a card** is handed which axes of the card's box are given (`config.boxGiven`), so it may draw itself in whatever shape the card is given: a code block fills a height given, its lines scrolling inside it ([A component in a card](#a-component-in-a-card)).

A reader's full height is a way of reading, not a size of the data: a stack (`card-stack`) whose height is given may be seen by its reader at its full height, and the switch layer's scrolling stack keeps that choice per presentation; both say it in the same words (`HEIGHT_FULL_WORDS`: *Its height follows what it holds*, *Back to its height*).

### Nodes pinned to the viewport

A node with `pin` (`top-right`, `top-left`, `bottom-right`, `bottom-left`) is **not on the canvas**: it stands in that corner of the viewport, over the canvas, the same size whatever the zoom, and does not move when the camera does, as the legend of a map stands beside it. `diagramNormalize` keeps it out of `graph.nodes` and answers it in `graph.pinList`, so it has no place in a layout, in the bounds a camera fits, in an arranger or in a search, and takes no line (a line to it is refused as one to a node that is not there). Its `position` is not read. `DiagramPinLayer` draws `pinList` with the card of each kind, outside React Flow; the canvas of a diagram (`DiagramERView`), the canvas of the switch layer (the scene focused only: a scene embedded in a card draws none) and a diagram without a canvas (in the corner of its block) each put it in their own box. Several in one corner stand one under the other; the corner at the top goes under the bar of a search open. Its kind is a legend (`card-legend`) more often than anything: [Legends](card-diagram-usage.md#legends).

### Default Layout

`defaults.layout` selects the diagram's automatic layout policy. Its default is `grid`, with two columns and gaps of 110 horizontally and 60 vertically. These defaults live in the visualization, not in the underlying canvas library.

```text
resolve renderer and node size
	-> measure content whose size is auto
	-> reserve every explicitly positioned node's rectangle
	-> place auto nodes in declaration order
			 scan grid cells left to right, then down
			 skip cells that overlap reserved or already placed rectangles
	-> measure anchors and draw connections
```

The grid begins at `{ x: 0, y: 0 }`. Cell width and height are the maximum resolved automatic-node width and height, plus the configured gaps. Renderer size estimates allow the first render; content measurements complete the layout. Repeat layout only when automatic geometry changes, not on every React render or camera movement. Explicit nodes never move implicitly, even if they overlap.

Reader dragging changes temporary positions only. Later measurements preserve those positions, and reloading the source restores the authored layout. In the planned visual edit mode, dragging writes a numeric `position` into the draft. **Arrange automatic nodes** leaves explicit nodes alone; **Arrange all nodes** explicitly replaces every position. A later `layered` policy can use an established layout engine such as ELK for ETL graphs while honoring the same fixed-node contract.

### Dimensions and Viewport

Numeric dimensions are outer node sizes in diagram units. `auto` width uses the renderer's preferred width; `auto` height follows its content. Runtime measurements are not automatically serialized. The node wrapper enforces numeric dimensions; overflowing content scrolls within it, and handles follow their anchor elements when scrolled. Handles outside the visible node are hidden until their anchors return into view. A renderer can declare minimum dimensions through `sizeMin`; incompatible authored sizes produce a validation error rather than silent coercion. Resizing and resize-axis controls belong to the planned edit mode.

<a id="numeric-dimensions-and-the-box-of-a-node"></a>**The box of a node scrolls only what its card really holds beyond it.** A scrollbar for a pixel or a margin is a defect, and the box is kept from it by construction, never by tuning sizes, hiding scrollbars or turning scrolling off: (1) the box (`.doc-vis-node-content`, in `DiagramRender` and `SwitchStatic`, so in every shell a node is drawn in) is `not-prose`, out of the page's typography: the margins, font sizes and line heights a page gives its headings, paragraphs and lists do not reach a card; a host that styles prose with rules of its own must keep them off `.not-prose` (`:not(:where(.not-prose, .not-prose *))`, as the typography rules of the doc page do). (2) A card whose height is fixed by the diagram (a scene title) sets what decides that height inline, from the same constant as its node. (3) A card that places parts in authored pixels gives them the node's box: its edge is drawn over it and takes no room (a color block's `::before`), so the box its parts are placed in is not smaller than the node by a border.

`viewport` groups all canvas settings. It is separate from node geometry:

| Field | Meaning and default |
| --- | --- |
| `size.width` | Positive CSS pixels or `auto` (default), filling the document width. Numeric widths are capped by available document width. |
| `size.height` | Positive CSS pixels, default 620. `auto` uses the same 620-pixel canvas fallback; canvas content does not determine document height. |
| `view` | `auto` (default), or `{ x, y, zoom }`. Translation is in canvas-local pixels, not diagram coordinates. |
| `range` | `auto` (default, unrestricted), or `{ x: [min, max], y: [min, max] }` camera-translation bounds. Pan/zoom completion and initial fitting clamp to these bounds; these are not world-coordinate extents. |
| `zoom` | `{ min: 0.15, max: 2.5 }`, requiring `0 < min <= max`. Saved view values must satisfy the range and zoom limits. |
| `isMiniMapVisible` | Boolean, default false. Enables a pannable, zoomable overview at the bottom right. |
| `featureList` | Ids of the [features](#features) of the registry this viewport offers for editing, none by default: `[parametric-canvas]`. An id the registry does not have is an error naming those it has. |

An automatic view fits the diagram after layout and measurement. An explicit view is restored without an automatic `fitView` overriding it. Ordinary reader panning and zooming do not rewrite the document. Inline and expanded canvases keep separate temporary cameras. In the planned edit mode, **Remember current view** copies the active canvas camera into the shared edit draft.

## Depth

Which thing is drawn over which is its **depth**: a node and a connection may write `depth`, a number, 0 when absent (`DiagramDepth.js`). The drawing order, from the bottom to the top, is the order by three things:

<!--renderComp=DiagramText-->
```text
depth   a higher one is drawn over a lower one      1  over  0  over  -1
class   at one depth: a background (a color block)  block < lines < nodes
        under the lines, the lines under the nodes
index   at one depth and class: what is written     nodes: [a, b]: b over a
        later over what is written earlier
```

So a diagram that writes no depth is drawn as it always was, and a depth is written only where that order is not the one wanted: `depth: 1` on a line draws it over the cards, `depth: -1` on a shape puts it under the lines and the blocks. A node pinned to the viewport is not on the canvas and has no depth (the field is not read); a copy a feature derives has the depth of its source.

**Drawing.** `diagramDepthZIndexMapGet(graph)` turns the depths into the z-index each thing is drawn with: the depths written are ranked, 0 at rank 0, and at rank r a background gets 2r − 1, a line and a node 2r (every renderer draws its lines before its nodes, so a line stays under a node of its rank). Without depths that is −1 for the backgrounds and 0 for everything else, the numbers of a diagram before it had depths. Every renderer reads that one map: the canvas (`DiagramERStore.sourceLoad`, the `zIndex` of each React Flow node and edge, which the switch layer and the animation draw too), a diagram without a canvas and a scene inside a card (`DiagramStatic`, `SwitchStaticScene`: one svg of lines per level of depth, `DiagramStaticLineLayers`). What the editor lays over the canvas (the anchors of a route, the marks of a feature: React Flow's viewport portal) stays over every node whatever its depth, and so does the dot of a free end. **The words of the lines stay over every line and node**, also one with a depth: drawn still, at the top z-index + 1 (`zIndexLabel` of `DiagramStatic`, `SwitchStaticScene`); on the canvas of scenes the same, given to each label (`SwitchEdge`), since a line with a depth is an svg of its own at its z-index, over React Flow's layer of labels, which has none. So a line drawn over the card it leaves (a depth) keeps its word readable.

**Moving in depth.** Four moves, each one step of the history (`DiagramEditStore.depthMove(target, how, { geometry })`; `target` is `{ nodeId }` or `{ connectionId }`):

| Move | The thing goes | Key |
| --- | --- | --- |
| `front` | over everything | Ctrl/⌘ + Shift + ] |
| `forward` | just over the nearest thing lying over it | Ctrl/⌘ + ] |
| `backward` | just under the nearest thing lying under it | Ctrl/⌘ + [ |
| `back` | under everything | Ctrl/⌘ + Shift + [ |

- **A move is exact**: the thing takes its new place and every other pair of things keeps its order (`diagramDepthMove`). As few depths as possible are written: the thing's own where a depth of it fits between its new neighbours, else whichever of two readings of the new order changes fewer things (from the bottom, a thing that would not be over the one before takes the smallest step up; from the top, the mirror). So a shape sent under a line of its own depth stays over the color block behind both, and it is the line that goes up to depth 1: no depth of the shape alone is over a block and under a line at once.
- **Forward and backward pass what lies on the thing** as it is drawn (the editor gives the boxes of the canvas; a line: the box of its path), so each step is seen. Without a canvas (an api on a diagram that is not drawn) they pass the next thing in the order.
- **A move with nothing to pass is refused** with its reason (*Nothing lies over it.*), and changes nothing. A draft whose structure is given takes no depth.
- `depthSet(target, depth)` writes the number itself, and takes the key away for 0; typed in the edit card it is one step.

In the editor a depth is changed from three places: the section **Depth** of the edit card of a node and of a line (the number and the four moves, each greyed with why when the order alone says it has nothing to do), the menu of a right-click on a node or a line (the engine's own actions, before those of the features, so the menu opens with no feature on; the empty canvas has a menu only where a feature offers something, or the host made an entry for a right-click there), and the keys above while a node or a line is selected. For an agent, the apis of every diagram component: `diagramDepthListGet` (the nodes and the lines in drawing order, each with its depth) and `diagramDepthSet { nodeId | connectionId, depth | move }`, over the same commands, on the draft of an open session or the data of the block like [the apis of a line](card-diagram-connection-line.md#the-apis).

## Connections

Connections have their own IDs and refer to `{ nodeId, handleId }` at each end. A table-column connection and an operator connection use exactly the same grammar. Multiple connections may share a handle; each remains independently selectable and editable.

| Connection field | Meaning |
| --- | --- |
| `id`, `source`, `target` | Required identity and endpoints. Connection IDs are unique within the diagram. An endpoint is a handle `{ nodeId, handleId }` or a **free end** `{ position: { x, y } }` in diagram coordinates; either end may be free, and a free end is drawn as a small ring exactly where it was left. |
| `renderer` | Internal line renderer `{ type }` or registered `{ component }`. |
| `label` | `{ text, position, distance?, isPositionSet?, orientation?, icon?, note?, tone? }` (`icon`, `note`, `tone`: drawn as a card label, [The label of a line](#the-label-of-a-line)), where position is a fraction along the path, default 0.5; `distance`, px along the path from the source, is read instead when given (the labels of a band, standing one under another: [Labels](card-diagram-arrange.md#labels)). Omission means **no label**; a label written with no words (`label: { text: '' }`) is **a label without words**, another state ([The label of a line](#the-label-of-a-line)). |
| `style` | Validated presentation fields: `stroke`, positive `strokeWidth`, and optional `strokeDasharray`. |
| `markerStart`, `markerEnd` | `none`, `arrow`, or `arrowClosed`. Defaults: no start marker and a closed end arrow. |
| `markerScale` | how large its arrowheads are, a multiple (above 0) of the size every line has; default 1. On the canvas a marker is sized in widths of its line (React Flow's `markerUnits: strokeWidth`), so a thin line has a small arrow: a `markerScale` gives it one that is seen. Drawn still, the same multiple of the still marker (8). |
| `isAnimated` | Boolean, default false. |
| `depth` | Optional number, 0 when absent: a line with a higher depth is drawn over the nodes of a lower one ([Depth](#depth)). |
| `route` | Optional routing data of its line type: anchors and handles ([Connection Lines](card-diagram-connection-line.md)), `waypoints` of a polyline, or what a registered renderer accepts. |
| `data` | Optional custom-renderer content, separate from the standard fields. |

Effective values come from built-in defaults, then `defaults.connection`, then the connection itself. Merge `style` and `label` by property. Replace `renderer` and `route` as whole values, so a custom component never inherits a competing internal `type`. An explicit empty label text hides an inherited label; `route: null` clears inherited routing. Identity and endpoints cannot be specified in defaults.

### The label of a line

A line **has a label or has none**, and a label **may have no words**. The two states are kept apart in the data, in the editor and in the apis: a line without a label writes no `label` (`hasLabel: false` once read), a label without words writes `label: { text: '' }` (`hasLabel: true`). Emptying the words of a label keeps the label; taking it away is a step of its own. A generator writes a label only when it has words.

| | Read | Edited |
| --- | --- | --- |
| no label | nothing | the line selected: a **+ Label** where its label would stand, which adds an empty label and opens it |
| a label without words | nothing | an empty box, its placeholder faint in it, typed at a click |
| a label with words | its words in a box with a solid edge | the same box, its words typed at a click; the line selected: a button above it taking the label away |

**Its words are a cell of the cell editing kit** (`DiagramEdgeLabel.jsx`), as every label of a canvas: words and icons (`/icon`, `{{icon:NAME}}`), no styles of words yet ([TODO](../../../main/doc_page_impl_TODO.md#edit-cell-style-canvas)). A click on them opens them for typing and makes the line what is selected; Enter or a click elsewhere keeps them, Escape puts them back. The label is html over the lines at its place along the line (`EdgeLabelRenderer`), drawn the same read and edited; the one of the line selected stands over the cards, with its controls. A right-click on it is a right-click on the line, whose menu has **Add label** or **Remove label**; the edit card repeats both, and its words. The commands: `connectionLabelAdd`, `connectionSet(id, 'label', text)`, `connectionLabelRemove`; the api `connectionLabelSet { text }` (`null` takes it away). Where the structure of the draft is given, a label is drawn as read.

**A label may be drawn as a card label** (`EdgeLabelCard.jsx`): when it names an icon (`icon`, a word of `CARD_ICON_BY_NAME`) or a note (`note`), its words stand in a pill with a clear edge after a round mark of its tone (`tone`) holding the icon, the note under them, the look of a brief card (`card-brief`), a little smaller. It is for a label that has to say what it is besides its words: a value a line carries from far off, an input it comes from (an app's function scene: *path*, *the input*). The same on the canvas of the switch layer, in a still picture and in the editor, where its words are typed as any label's and its mark and note stay. A label with words alone is drawn as before.

**Where it stands along the line is free or set**, two states:

| | Written | What arrangers do | On the canvas, the line selected |
| --- | --- | --- | --- |
| **free** (the default) | no `isPositionSet`; `position` (or the `distance` a band gave it) is where it stands now | may place it again, as any label they place | the open lock of its group |
| **set** | `isPositionSet: true` and `position`, its **position ratio**: a part of the line's length, 0 at its start, 1 at its end | never move it: whatever an arranger answers for it is dropped (`diagramArrangeRun`), the placer counts it as fixed and keeps the other labels clear of it, a band of labels leaves it out | the pressed lock of its group |

It is set by **dragging the label along its line**: it slides to the place of the line nearest the pointer (to a hundredth of the line, a thousandth with Shift), its position ratio under it, and dropped it is written as one step; a press that does not move is a click, and types its words. It is also set where it stands by the lock of its group, **Set label position** of the right-click menu, or the edit card: **Position** (Free, Set) and **Position ratio** (a number from 0 to 1, typed: set). Freed (the lock again, **Free label position**, the edit card), it stands where it is until an arranger places it. The ratio is of the line as it runs: a line rerouted keeps its set label at the same part of its length. The commands: `connectionLabelPositionSet(id, ratio)`, `connectionLabelPositionFree(id)`; the api `connectionLabelPositionSet { position }` (`null` frees it).

**Its words stand level or along the line** (`orientation`), three ways, a label written before any being level:

| | Written | Drawn |
| --- | --- | --- |
| **level** (the default) | no `orientation` (or `horizontal`) | its words level, wherever the line runs |
| **along the line, where they fit** | `orientation: along` | its words turned to run along the line where the label stands: down a vertical stretch, from top to bottom whichever way the line runs (never upside down: `labelAngleOf`), level on a horizontal one, at the angle of a curve on a curve. A label level across a vertical stretch among other lines reads as its neighbors' as much as its own; turned, it lies on its line alone. **Only where its words fit**: the line straight for half their length and 8 px more on both sides of the label's point (`labelAlongFits`). On a line shorter than its words (a short line between two cards close together) it stands level, since turned it would run into the cards at the ends |
| **along the line, always** | `orientation: alongForce` | turned wherever it stands, fitting or not |

It is turned where it is drawn (`pathLabelPlaceOf`: the point and the angle of the path there; the label's box centered on the point and rotated, `labelTransformOf`): on the canvas, in a static scene, in a block of scenes. Edited, it is turned until the line is selected, its words opened or it is dragged: then it stands level, to be typed and moved. The placer of the arrangers decides at each place it weighs as the drawing does: turned where the words fit there (covering as much height as they are long on a vertical stretch), level where they do not; forced along, turned everywhere and kept off corners ([Labels](card-diagram-arrange.md#labels)). A whole diagram may turn all its labels by its defaults (`defaults.connection.label.orientation: along`). The edit card: **Words** (Level, Along the line where they fit, Along the line always); the command `connectionLabelOrientationSet(id, orientation)`, the api `connectionLabelOrientationSet { orientation }`. `DiagramAwsArchitecture` turns every label it draws.

A label with a solid edge is the look of every label of a line: on the canvas, in a static scene and in a block of scenes (`--doc-vis-label-edge`).

Internal renderer types are `straight`, `bezier`, `step`, `smoothstep`, and `polyline`. `smoothstep` is the default. The first four use React Flow path helpers and reroute from the current endpoints. `step`, `smoothstep` and `bezier` can also have a route of anchor points, which follow the ends and are the way to shape a line by hand: their whole design is in [Connection Lines](card-diagram-connection-line.md). `polyline` is the older manual-route renderer, with fixed points:

```yaml
renderer: { type: polyline }
route:
  waypoints:
    - { x: 510, y: 180 }
    - { x: 510, y: 320 }
```

Waypoints are absolute diagram coordinates. Moving a node updates the line's endpoints but leaves those authored intermediate points in place. Automatic path segments are derived geometry, not editable points pretending to be saved waypoints. A renderer that does not accept a route rejects it; changing the line type drops a route the new type cannot read (an undo brings it back).

A custom edge uses the unified registry's `visualizationEdge` placement and `expose.visualizationEdge` metadata. Optional `routeValidate(route)` throws for unsupported routing data; without it, non-null route data is rejected. `data` is passed as component content. `config.visualization` supplies `connectionId`, the resolved `connection`, `source` and `target` with `{ x, y, side }`, resolved `markerStart`/`markerEnd`, `isEdit: false`, and React Flow's `BaseEdge`. The renderer returns SVG content inside the edge group and can use `BaseEdge` for a wide interaction path. It cannot bypass endpoint validation or write files itself. Selection, reconnection, and field-edit controls belong to the planned edit mode.

## The Table Card

`TableCard` (`TableCard.jsx`) is the one card renderer: a title line (name and a subtitle), an optional description, head fields, a header of the card's **fields** and its **rows**, one cell per field, without any limit on their number. What a node type shows in it is the **schema** of its kind (`TableCardSchema.js`, `cardSchemaGet(node, registry)`): where the rows live (`columns`, `properties`, `rows`), the anchor prefix of a row, the fields (fixed for the Dataverse and resource cards, authored in `data.fields` for the generic `table`), the properties of the Table and Row tabs, how a new row starts, and whether rows and the title line take handles. This series has two generic cards on it: the `table` kind itself (fields authored in `data.fields`), and the **resource card** (`ResourceNodeCard.jsx`, `resourceCardSchemaBuild`): head fields under the title and property rows of name and value, with an accent color, which a series uses for the resources of its platform (a flow step, a business rule, a cloud service). The Dataverse card of the Power Platform series is the table card with a fixed schema and small render hooks (a badge, a key cell, a required star, a tooltip); a new card-like kind is a schema and, at most, a variant like these.

**A card says more of its rows than its kind knows through its data**, whatever its kind (`cardSchemaGet` adds them to the schema), which is how a diagram made from data shows what it keeps of each row (how a column of a table is migrated or compared, what an option is written as) on the card of the thing itself:

```text
fieldExtraList         further fields, drawn as columns after those of the kind
rowPropertyExtraList   further properties of a row: in the edit card, not drawn
  { id, label, kind?: text | enum | bool | number, isReadOnly?, isMultiline?, placeholder?,
    values?, valueLabels?, isSearchable?,      of a choice (enum): what it can be, in which words
    valuesKey?, valueLabelsKey?,               the key of a row holding the values that row can take,
                                               and words of its own for some of them
    valueTones?: { value: tone },              the color a value is written in, in its cell
    width? }                                   of the column of a field (a css grid track)
```

A field written in `data.fields` of a generic `table` takes the same options, so an authored column may be a choice or only shown. A choice reads as the words of its value, an empty one as nothing.

The read and edit layouts of a card are one grid: without an editor a cell is text, with one it is a control in the same box, so a cell starting or ending editing moves nothing. A control reaches 2 px outside the cell on each side for its hover, so its words stand and wrap as when reading, and a menu with no value shows nothing, however its list calls that. Every row and the description are `nodrag nopan`, so a drag in them selects text and a drag on the title line pans the canvas (reading) or moves the node (editing); no part of a card is `nowheel`, so the wheel over a card zooms the canvas like the wheel over empty canvas and never scrolls the page.

### Compact cards

For diagrams of many cards read at a glance, the base series has a dense look of the table card and two cards of its own (`CompactCard.jsx`):

```text
table, isCompact           card-note                card-brief
┌ name ───── subtitle ┐    ┌ T4  L  hard       ┐    ( ◉ Title        )
│ row        type   ⎫ │    │ a line of text    │    (   a figure  b  )
│ row        type   ⎭─┼─   │ 8h 02m     2      │
│         ⋮         ⎫ │    └ runtime  retries ─┘
│ row        type   ⎭─┼─
└─────────────────────┘
```

| `table` data | Meaning |
| --- | --- |
| `isCompact` | small type, tight rows, a dark title line |
| `tone` | the color of the title line: `blue`, `teal`, `green`, `amber`, `red`, `violet`, `slate` |
| `columnTemplate` | the widths of the columns, as css grid columns (`5rem 1fr 4rem`) |
| `isFieldHeaderHidden` | no line of field names |
| a row's `isEllipsis` | it stands for rows left out: one `⋮`, so a table of any length shows in a few lines |
| `rowDisplay` | any table card: which rows are drawn, in which order, with row breaks for what is left out ([Table Card Views](../comp-mdx/power-platform/comp-diagram-er.md#table-card-views)) |
| `viewList`, `viewDefault`, `isViewSwitcherHidden` | the views of a table card, each of a mode with its parameters; a card declaring none has its plain view ([Table Card Views](../comp-mdx/power-platform/comp-diagram-er.md#table-card-views)) |
| a row's `tone` | a tint of the row |
| `rowGroupList: [{ id, rowFrom, rowTo, tone }]` | rows taken together: a bracket beside them in a gutter on the right, and the anchor `group/<id>`, so a line leaves from the middle of the rows; what a table split into batches is drawn with |

`card-note` holds `title`, `tag`, `isTagHard`, `text`, `tone`, `metaList: [{ value, label }]`; `card-brief` holds `title`, `icon` (a word of `ICON_BY_NAME`), `tone`, `statList: [text]`. Neither has rows: a line joins the body. Every row of a table card carries `data-row-id`, which the [animation](card-diagram-animation.md) reaches it by.

`card-database` holds `title`, `text`, `tone`: a cylinder drawn at the size of its node with its name inside, the title as large as fits. A line joins its body.

<a id="labels"></a>`card-label` is a label: the pill of a brief card as wide as its words (`title`, `icon`, `tone`, `statusTone`: a dot after its words), for something that has no card of its own. **A label may carry settings**: the properties its data declares (`propertyList`, in the form of the fields above), their values beside them in its data. In the editor a click focuses it, and the edit card shows what it carries beside it, to its right where there is room: a few settings of a whole diagram stand so as one small label instead of a card of their own. The same holds for any node that is no card: `nodePropertyListGet(node, registry)` gives its properties, those of its kind (`contract.propertyList`: the words of a note, of a brief card, of the title of a scene) and then those its data declares.

<a id="icon-nodes"></a>`card-icon` (`CardIcon.jsx`, `CardIconData.js`) is something among many: a small round mark with its words beside it, for a graph of things rather than of contents. It says what a thing is and how it stands; what the thing holds is another scene, or another page of whoever draws the graph.

```text
( ◉ ) Title            title, text?            the words beside the mark (labelSide: right, the default)
      a line of text   icon, tone              a word of CARD_ICON_BY_NAME, a tone of the compact cards
                       statusTone?             a dot on the mark: the state of the thing
                       isFocus?                the one the graph is about: larger, filled
                       isGhost?                not there yet: a dashed mark (add one)
                       badge?                  a word marking what sort of thing it is (EXAMPLE): small
                                               capitals in a dashed outline after the title
                       isBadgeUnder?           the badge before the line of text instead: a narrow
                                               node keeps its width for its title
                       labelSide: bottom       the words under the mark; isLabelHidden: the mark alone
(·) Title  text        isCompact?              a row of a list, as a file manager lists files: a
                                               smaller mark (18), the words on one line, the text
                                               dimmed after the title and giving way first
```

A compact one gives its room in that order outright: its title and badge never shrink while the dimmed text has room to give (`flex: 0 0 auto; max-width: 100%`, the title giving way inside), since a title shrunk by a fraction of a pixel, which a mere ratio of shrinking still gives it, shows an ellipsis though its words fit; what is left past the words is clipped.

Its title is laid over a hidden copy of itself in the weight of the one shown (`isFocus`), so marking another moves nothing after a title: its badge, the words under it, the anchor `text` and the line leaving there (the path bar and the tabs of the switch layer keep their width the same way). It has three anchors: `icon`, the mark, where the lines of a graph end; `text` (right side only), a little after the end of its words, whichever of the title with its badge and the line under it is longest, for a line leaving a node drawn wider than its words (a column of nodes of one width); and `body`, the whole node. A search finds it by its title, the line under it and its badge (`contract.searchMatch`), never by its icon or tones. With its words beside the mark, the card is as wide as the mark and its words, not as its node (a column of nodes has one width): the outline of a hover or of a search goes around them, a few pixels apart, while the node still takes a click on its whole width; `text` stands past that outline, so no line runs through it. Its size is written by whoever draws it, since a graph is laid out before it is drawn; its kind says where the mark is in a node of a given size (`contract.anchorRectEstimate(node, anchorId, rect)`, a hook of any kind whose anchors are not its whole box), which is what an arranger without a drawn diagram asks ([the estimate](card-diagram-arrange.md#the-contract)). `card-caption` (`data.text`) is a few small words over a group of such nodes. Both are generic: which things there are, how they hang together and where they go is the business of the layer that builds the diagram.

<a id="icons-in-a-text"></a>**Icons in a text of a card.** The words of a color block (its labels, its columns) are a text of the [cell editing kit](../../../main/doc_page_impl_edit_cell.md): drawn with `CellValue`, typed in place with `CellField`, and an icon is a token among them, `{{icon:database}} Source database` (`CardIconToken.jsx`: drawn at the size of the words, typed with `/icon` or `{{icon:`, changed from its card when clicked; the names of `CARD_ICON_BY_NAME`). It is a kind of the package's own, handed to `useCell`, not of the page. A generator writes it with `cardIconTextBuild(icon, words)` and reads the words back with `cardIconTextStrip` (`CardIconTokenData.js`, no React). The labels are written with `nodeDataSet(nodeId, keyPath, value)` of the store, a value inside the data of a node that no schema describes, through `changeApply` like every change. The other cards still type their cells with the host's text control (`CardCell`); moving them to the cell editing kit is the next step of the same kind.

`card-matrix` holds rows and columns with headers and a mark where they meet: `rowList`, `columnList` (`[{ id, label, title?, link?, tone?, isGroupStart?, band? }]`: `title` what a pointer on the header reads; `isGroupStart` a thick line before it, dividing rows or columns into groups; `band: { id, tone }` its row or column shaded across the matrix in the tone, lighter where a row and a column of the same band cross, so a band of both reads as a cross: `cardMatrixBandOf`), `cellList` (`[{ row, column, mark?, title?, link?, tone?, isLoop? }]`: a dot in the middle of the cell, with `mark`, a count say, in small words beside it; `tone` fills the cell and its dot in a tone, so the cells read as a heatmap, a state per cell; `isLoop` a row meeting itself, a table looking itself up: a small arrow going round a smaller dot, centred in the cell and never past its edges, on a lighter tint, rather than a sign beside it), `title`, `subtitle`, `rowAxisLabel`, `columnAxisLabel`, `columnHeadDirection` (`vertical` by default, or `horizontal`), `rowHeadWidth`, `cellSize`, `isDiagonalMarked`. It has the frame, title line and rows of a table card, and knows nothing of what they are. A header or a cell with `link` opens that path on a canvas that switches scenes. `cardMatrixWidthGet` gives its width without drawing it, and a line joins its body.

<a id="the-sheet-card"></a>`card-sheet` (`CardSheet.jsx`, `CardSheetData.js`, `CardSheet.css`) is **one sheet of a spreadsheet as the spreadsheet shows it**, for a figure explaining a workbook (a file a person fills in, a report a tool writes): its window (`fileName`, the bar: the app's icon at its left, the file's name, the window's buttons ─ □ ✕ at its right, as Windows draws a window; the user, 2026-12-05), the letters of the columns and the numbers of the rows (`isGridHeadHidden`: neither), a grid, the cells, the tabs of the workbook under it (`tabList`, `tabActive`: the one shown white, the strip moved so it is in view, `…` where tabs are cut), and **notes** beside it. `columnList` (`[{ width?, letter? }]`: a width in pixels, else as wide as what the column holds); `rowList`, each `null` (an empty row) or `{ kind?, height?, cellList }`, its `kind` one of `body` (default: its cells edged), `head` (a table's heading: filled, bold, centred), `text` (words running on over the empty cells after them, widening no column), `title` (larger, bold), `section` (bold); a cell is words or `{ text, column?, span?, down?, align?, isBold?, isWrap?, fill?, link? }`: `column` where it starts (else after the cell before it, past what a cell above takes down), `span` the columns it takes or `rest` (to the last column: a long list in one cell), `down` the rows it takes (an item over several rows, its words at its top), `isWrap` its words wrapping within it (lines of 15 px, any letter ending a line, as a generator reckons them; the row given the `height` they take), `link` what a click on its words opens, shown as a spreadsheet shows a hyperlink (`data-switch-link`: a scene, or `box:{region}`, another sheet of the workbook drawn in the same scene). Two cells in one place are refused, naming the place (`cardSheetLayout`). `noteList` (`[{ row, column, title, head?, itemList: [{ value?, meaning? }], turnRow?, leaveAt?, moreList?, lane?, down?, foot? }]`) says what a cell may hold that the sheet does not show: **a small table** at the right of the window (the user, 2026-12-05: values and meanings aligned), its title a row across it, the heading of its two columns (`head`, 値 and 説明 by default), a row a value and what it means, a value repeated on the rows after it (or left empty there) one cell over them (`cardSheetNoteGroupList`), then `foot`, a line under the table without an edge (a ※ on the values); the cell framed (`down`: the rows framed from it, a whole column when the note is on what a column holds, its arrow leaving the last of them; the user, 2026-12-05) and **an arrow that never runs along a line of the grid**, red as every curve that explains (`--doc-card-sheet-pointer`) (the user, 2026-12-05: a curve along the edges of cells cannot be followed): up (or down) out of the cell's edge, inside it near its right (or at `leaveAt`, a fraction of its width), a rounded turn at the middle of another row, then level to the note's title, which stands in that row (`cardSheetNoteArrowPath`; a row past the sheet is a row of `rowHeight` under the window, `cardSheetRowMiddle`). A note's rows are as tall as the rows of the sheet beside it (as a workbook's notes are its rows), so an arrow into any row of it meets the middle of a row. **More cells** (`moreList: [{ row, column, rowOffset, leaveAt? }]`, the user, 2026-12-05: the result of a table comparison as well as of a row count): an arrow from each into the note's row `rowOffset` under its title, the row of the value that cell holds. **A second column** (`lane: 1`): a note standing further right, its arrows passing the first column between its notes, for two notes whose cells are near each other and both want the rows beside them. **A note may stand below the window instead** (`place: 'below'`, the user, 2026-12-06: a note on a column far from the right edge, whose arrow would cross the whole sheet): under the window, a little right of where its arrow leaves its cell (`leaveAt`, 0.2 of its width by default), the arrow straight down out of the cell's bottom edge, a rounded turn, then level into its title; notes below one after another from the left (`CARD_SHEET_BELOW_GAP`, `CARD_SHEET_BELOW_INSET`). The row is `turnRow` when given (a generator routing its sheet as the card would, so a copy of it elsewhere agrees); else **weighed** (the user, 2026-12-05: through cells relatively empty, never through a cell another arrow leaves): every row's path costs a row away 1, words crossed 20, a cell another arrow leaves 150, another arrow crossed 40, an edged cell 0.3, another arrow run beside (nearer than 16 px over rows both pass) 80; notes never overlap; every order of placing them is tried and the cheapest kept (`cardSheetNoteRouteList`; it places one column of notes and leaves `moreList` out: a generator giving those places them). The notes are placed once the card is drawn, from the cells as laid out (`offsetLeft`, never the screen: the zoom of the canvas changes nothing), again when the grid changes size. `rowHeight` (22) and `accent` (the tab shown, #217346) are its own; it keeps a spreadsheet's light colors whatever the theme. It is as wide as what it holds (`isWidthFit`, no resize); `cardSheetSizeEstimate` reckons its size for whoever places it without drawing it, with the measures of its CSS. Its cells and notes are selectable words (`nodrag nopan`); a search finds it by them, its tabs and its file. **In the visual editor its cells are edited in place** (2026-12-09): a click on a cell's words opens a field on them (`CellField`, as a table's cell), Enter or a click elsewhere writes them into the draft (`nodeDataSet` on `rowList[r].cellList[c]`, its `text` when the cell is an object; `cellIndex` and `isObject` of a placed cell say where), the grid and the notes laid out again; a cell naming a key (`textKey`, `textValues`) has its words written into the item of the document's words on Save ([Words kept apart](card-diagram-flexible-switch.md#words-kept-apart)), any other into the document. Not offered by the editor: a generator writes it. One sheet is one node: a figure of a workbook of seven sheets is seven nodes, not thousands of shapes.

<a id="the-sheet-switcher"></a>`card-sheet-switch` (`CardSheetSwitch.jsx`, `CardSheetSwitchData.js`, `CardSheetSwitch.css`, beside the sheet card) is **a workbook as a list of its sheets**, standing beside a figure that is one of them, as the tabs of a spreadsheet let a reader go from sheet to sheet (2026-12-08): its `title` (what the workbook is), the bar of its file (`fileName`, the sheet card's bar: the app's icon and the file's name), then its sheets one under another in their order (`sheetList: [{ name, link?, note? }]`), the one the scene is (`sheetActive`) white with the accent's bar at its left. A sheet with a `link` opens it on a click (`data-switch-link`, as a cell of a sheet: a scene, or a link the host of the canvas answers, [`config.linkOpen`](card-diagram-flexible-switch.md#links-that-leave-the-viewport), such as a figure of its own); one without is greyed, its `note` (a default otherwise) saying why under the pointer: a sheet only the file has. It is as wide as its longest name (`isWidthFit`, no resize); `cardSheetSwitchSizeEstimate` reckons its size for whoever places it. With every sheet's `link` and no `sheetActive`, the card lists a workbook (a scene of every workbook of a set, each a card). Not offered by the editor: a generator writes it.

<a id="the-callout"></a>`card-sheet-callout` (`CardSheetCallout.jsx`, `CardSheetCalloutData.js`, `CardSheetCallout.css`, beside the sheet card) is **a callout as a spreadsheet draws one** (2026-12-09): a box and its pointer to a point drawn as **one outline**, so the pointer opens out of the box with no seam, and a figure drawn with it is the same shape in a workbook: Excel's rounded rectangular callout (角丸四角形吹き出し; DrawingML `wedgeRoundRectCallout`, `wedgeRectCallout` with no radius). Its data: `tip` (`{ x, y }`, the point it points at, from the top left of its node), `radius` (its corners in px, 4 by default), `text` and `textSize` (words in it at its top left, if any), `strokeWidth`; its fill and edge are the [style of the node](#the-style-of-a-node). **Its pointer is that shape's, exactly** (`cardSheetCalloutGeometry`): it leaves the side facing the tip (the top or the bottom when the tip lies more above or below the box than beside it, as parts of its height and its width), its base a quarter of that side, from 2/12 to 5/12 of it when the tip is before the middle, else from 7/12 to 10/12; so a figure places the box with the middle of that base (3.5/12 or 8.5/12 along the side) over the tip. The geometry also answers `adjustList`, what a workbook sets (`Adjustments`: the tip from the middle as parts of the width and of the height, the radius as a part of the shorter side) to draw the same callout. What it explains stands over it as other nodes (a table drawn of shapes, a label), or as its words. Offered by the editor (**Callout**).

<a id="an-image"></a>`card-image` (`CardImage.jsx`, `CardImageData.js`) is **a picture drawn to the size of its node**, kept whole (`object-fit: contain`): the official icon of a product beside the name of what it holds. `src` is the picture (a `data:image/…` url a generator writes, an https url, or a path of the page; never a script), `alt` what it shows (said under the pointer and to a screen reader). Not offered by the editor: a generator writes it.

`card-index` (`CardIndexData.js`) is many things as small note cards of their two names, in a grid, in groups: `columnCount`, `itemWidth`, `groupList` (`[{ id, title?, note?, tone?, variant?, linkPrefix?, isIdText?, itemList: [{ id, title, text?, tone?, variant?, link? }] }]`). What a group says (its tone, its variant, `linkPrefix` + the id of an entry as its link, the id as its second line with `isIdText`) holds for each entry that says nothing of it, so a long index is written short. An entry with a link opens it on a canvas that switches scenes (`data-switch-link`); a search finds an entry by either of its names. It is one node however many entries it holds: thousands of entries cost one card, not thousands of nodes. `cardIndexWidthGet`, `cardIndexHeightGet` give its size without drawing it. `card-legend` (`CardLegendData.js`) says what the looks of a diagram stand for: `groupList` (`[{ id, title?, itemList: [{ id, label, swatch?: { tone, variant? }, line?: { color, dash?, width?, opacity?, isArrow? }, toggleKey? }] }]`), a note card as drawn or a line as drawn beside its words. **An entry with `toggleKey` has a check box** (2026-12-09): it shows or hides on the canvas every node and line whose `legendKey` is that key (a line, its label too); **the box of the title line shows or hides every kind at once** (indeterminate while some are hidden). What is hidden is the reader's, for the canvas the legend stands on, never written into the diagram: the legend writes a rule per kind hidden into a `<style>` of its own, scoped to that canvas by an attribute it puts on its React Flow root (`legendCanvasOf`: the one it is a node of, or, pinned, the one beside it), and the canvas draws a node or a line of a kind with the class `legendKeyClassOf(legendKey)` (`DiagramERStore`, the labels of `DiagramEdgeLabel` and of the switch layer's lines). A generator that routes its lines keeps `legendKey` on them. `opacity` (0.1 to 1) is how much of its panel stays, the diagram showing through below 1; the reader's choice of the button on its title line (kept in `localStorage`, for every legend) goes first. A legend is tight, taking as little of the canvas as it can (rows of 16px, small samples): its CSS and `cardLegendHeightGet` count with the same measures. Neither is offered by the editor: a generator of views writes them. `card-graph` (`CardGraphData.js`) is a graph in one node: `itemList` (`[{ id, x, y, shape: square | label, width?, title, text?, tone?, variant?, link? }]`, placed by whoever builds it) and `lineList` (`[{ from, to, color?, dash?, width?, opacity?, isArrow?, title? }]`, straight from the edge of one item to the edge of the other), for a graph too large for a node per thing; a search finds an item by either of its names, a square found is framed and the one the search is on shows them (the names of every match would cover each other), a pointer on an item lights its lines. It is drawn to stay cheap with thousands of things: the lines of one look (color, width, dashes, opacity) are one path and their arrowheads one more, so the browser lays out a handful of shapes rather than a line each; the lines of the item under the pointer alone are drawn again, lit, each with its words; its items say their `box-sizing` outright, since a page whose base rule inherits it (MUI's CssBaseline) resolves the style of each placed item anew, many times slower. A `card-note` may have a `variant`: `dashed` (a dashed frame: what stands elsewhere) or `bar` (a bar of its tone at its left), to tell apart things of one tone. It fills its node (a node of height `auto`: as high as its words), so the handles on the box of its node and the lines ending there stand on its edge, its words at its top. **A card with a link, hovered**, has a ring on its edge drawn inside it (an outline with a negative offset): the box of a node clips what it holds, and a ring or a shadow outside the card would be cut to whatever of it lies in the box; an icon node and a mark draw their own.

## Card Editing

`visual` edits inline YAML and, with `meta.isEditAssetAccepted: true`, writable, unlocked asset data at its head version. Every diagram and standalone card shares the editor (`DiagramVisualEdit.jsx`) and its store (`DiagramEditStore.js`), alongside source editing. The editor renders the same view as reading and hands it an `editor` object; the store holds the draft and the selection; the canvas interactions are translated into store commands by the editor.

| State | Responsibility |
| --- | --- |
| YAML draft | Preserves authored data and comments, without serializing React Flow objects. Every command changes the YAML document through `changeApply`, which validates the result with `diagramNormalize`, keeps the previous draft with a message when it is invalid, and records the step in the history. |
| `history` | The states the draft went through in this session ([below](#history)): what undo puts back and redo repeats. Kept with the session in the browser, never saved. |
| `path` | Where the author is in the principal of the edit card ([below](#the-path-of-the-edit-card)): a card with one of its rows, fields, cells, properties or lines, a line by itself, or many things at once ([Selecting](#selecting)); `[]` for nothing. The one state the edit card and the highlights of the canvas are drawn from; `selection` (`{ nodeId, rowId, fieldId, connectionId, propId }` or `{ connectionId }`) and `cardTab` are computed from it for the cards. Not a step of the history. |
| `cell` | The cell being typed, with the value it had, so Escape restores it. |
| `interaction` | A gesture in progress (`connect`, `detach`, `reconnect`, `nodeDrag`): the edit card is hidden while it lasts. |
| `create` | The create panel, at a canvas position. |
| `isDirty`, `saveTarget` | As before: the draft compared with the initial text; `asset` or `inline`. |

### Object first, then its mode

In a drawing program such as Photoshop or Illustrator **the tool comes first**: the author picks a tool (the pen, the direct selection, the anchor point tool), and it acts on whatever the pointer meets, on every object of the canvas. The editor of the framework goes the other way, by design: **the author selects a thing first, then chooses which of its parts to work on.**

<!--renderComp=DiagramText-->
```text
a drawing program              this editor
tool  ─►  any object           thing  ─►  one of its modes
(pen, anchor point, …)         (a card)   Node · Rows · Lines · Handles · Reference points
the tool says what a click     the thing says what it has: a mode is a tab of its edit card,
does, on every object          and what the canvas shows of that thing while the tab is open
```

A thing has several sorts of parts: its words and properties, its rows, its lines, its handles where lines attach, its reference points, the lines of a locator. Each sort is a **mode of the thing**, and the modes are **the tabs of its edit card**. While a mode is open the canvas shows that sort of part **of that thing alone** (named, grabbed, a **+** where one may be added), and nothing else of it is grabbed (no line starts from it, no resize handle is drawn); the rest of the canvas is as before. A mode is left by another tab, Escape step by step, or another thing selected. It is state of the editor, never a step of the history; what is changed in it is.

**Every mode is reached two ways**: from the edit card (its tab, and a button where a section of the card speaks of it) and from the thing on the canvas (a gesture on one of its parts, such as a double-click on a handle or a click on a chevron of a locator, and the right-click menu of the thing).

Why the thing comes first:

- **The thing says what can be done with it.** A card with rows has a tab of rows, a member of a parametric group a tab of reference points, a line by itself none of handles. A tool bar would have to offer every sort of part to every thing, and be wrong for most.
- **The scope is seen.** On a canvas of many cards, a global "handle tool" would draw the handles of every card at once, and a click on any card would do what the tool says, which the author has to remember. A mode of the selected thing draws the parts of one thing, and every other thing behaves as always.
- **One selection.** The path is the selection and the mode at once (a tab is a place in the path), so the card, the canvas and Escape agree on where the author is.

The one exception is creating: the tool bar of the parametric canvas arms a tool, and the next gesture on the canvas makes a new thing ([Creating](card-diagram-parametric-canvas.md#creating)). A tool only creates; it never changes what is there, and once made the new thing is selected and edited in its own modes.

A feature adds a mode of its own as a tab (`cardTabListGet` of its session, `{ id, label, isActive, open() }`): its card stands under the same tabs (`cardModelGet`), and choosing a tab of the path leaves it (`modeLeave`). A new sort of part of a thing is made a mode the same way, never a tool of the bar: a tab of the card, what the canvas shows while it is open, and a gesture on the thing that opens it.

### The handles of a node

Where lines attach to a node ([Handles and Anchors](#handles-and-anchors)) is the tab **Handles** of its edit card, a mode like any other, offered for every node of a diagram (with rows or without; a standalone card has no lines and the tab is greyed). Its path is `node(id) > handles`, and `> handle(id)` for one of them.

| Where | What |
| --- | --- |
| the list | every handle: its id, which way lines go through it, its part, side and place, how many lines it has; **Add handle** (on the freest side of the node, in the middle of the widest gap); the remove button of an item |
| one handle | **On** (the part: the node, its title line, a row, its footer; offered when the node has more than its body), **Side** (those the part offers), **Along the side** (0 to 1: the top or left end is 0), **Lines** (in, out, both), **Takes** (many lines, one), **Square shown** (`isMarkerHidden`), and **Remove handle** |
| the canvas | every handle of the node named beside it, outside the edge; the one open ringed; a **+** on each edge of the node, in the middle of the widest gap between the handles there, adding one where it stands; the node brought to the front while the mode lasts, so no neighbour covers its handles; no resize handle |
| a click on a handle | opens it in the card |
| a drag of a handle | moves it along the edges of its part, round a corner onto another side; it snaps to twentieths of the side (hundredths with Shift); its lines follow as it moves; dropped, it is written as one step and opened |
| Delete | takes away the handle open, saying first what becomes of its lines ([Removing what is selected](#removing-what-is-selected)) |

It is entered from the tab, from **Handles…** of the right-click menu of the node, and by a **double-click on a handle** of a node outside the mode (that handle open). Outside the mode a handle is what it always was: a click steps through its lines, a drag draws a line. A row of a table also keeps its own **+** at its edges and the switches of its handles in the tab of the row: a quicker way for the common case.

```text
DiagramNodeHandle.js       pure: handles read with their defaults, a free side and a free place, a new id
                           (the part and the side: body-right, email-left), the side and place a point
                           means (handlePlaceOfPoint), where the lines of a handle removed go
DiagramEditStore           handleAdd, handleAnchorSet, handleDirectionSet, handleMarkerHiddenSet,
                           handleAttachPolicySet, handleRemove (handleRemovePlanGet), handleSideSet
                           (the switches of a row); nodeAnchorListGet: the parts a node offers, read as
                           validation reads them; handleModeGet(nodeId): the mode, read per node
DiagramEditCardModel.js    the tab: the list and one handle
DiagramRender.jsx          the canvas in the mode (DiagramNode): names, +, the drag
DiagramApiList.js          nodeHandleListGet, nodeHandleAdd, nodeHandleSet, nodeHandleRemove
```

### The path of the edit card

The path (`DiagramEditPath.js`) is a list of segments: a root (`node(id)`, `connection(id)`, or `selection(node:a, node:b)` for many things at once, which nothing follows: [Selecting](#selecting)), then a collection of the card (`rows`, `fields`, `lines`, `handles`) or a property (`prop(id)`), then an item of the collection (`row`, `field`, `line`, `handle`, named by `id`, `index` or `name`), and under a row a `field` for the cell. `pathResolve(path, store)` turns a path into its **display** (`principal`, `nodeId`, `connectionId`, `rowId`, `fieldId`, `propId`, `handleId`, `tab`, `view: detail | list`) and its canonical form, following redirects: an item that does not exist goes to its collection, a collection a card does not have goes to the card, a root that is gone goes to nothing, and the store's `redirectRuleList` (`(display, path, store) => path | null`, a hook for hosts) is applied after the built-in redirects, with a hop limit so a wrong rule ends at the root. A collection may be spelled with the card's own word for it (`columns` for the rows of a Dataverse table, the fields of a generic table), and `pathParse` / `pathFormat` give the text form (`node(id=customer) > rows > index=1`). `tabPathGet(display, tab)` is where a tab leads: the subject the display has for it, or its list; `selectionPathBuild` is the path of a click on the canvas.

The store keeps the path canonical: `pathSet` resolves what it is given, and every successful `changeApply` re-resolves (`pathNormalize`), so the display is always of things in the draft. Commands that create focus their result; commands that remove go to the list the thing was in. `cardTabSet`, `select`, `selectConnection`, `handleClick` (the rotation through the connections of a handle, ending on the card's `lines` list) and `pathUp` (Escape) are all `pathSet` in other words.

**The edit card** (`DiagramEditCard.jsx`) is a popup of the edit layer beside the **principal** of the path (the node on the canvas or the standalone card; a line: **beside its label**, where it was clicked, or beside the box of its two ends when it has none), never beside the row or cell within it (`editor.anchorRectGet`; the canvas answers the box of a label with a `holdKey`, and the card keeps the width that label had when it opened, in units of the canvas, so words the card changes, a reason typed, do not move it). Its top edge is computed from the principal's rectangle alone and its height is capped by the room below, so the card grows and shrinks downward and never moves while the author works in it. Its content is data (`DiagramEditCardModel.js`: the tabs with the path each leads to, the segments of the path bar, and the view: the detail of one thing as sections of properties and actions, or the list of a collection as items) rendered by the host's `PropEditor` (`config.components.PropEditor`, with a plain form when the host injects none) under the card's own tabs and the host's `PathBar` (the shared `.doc-path` look): the card's tab (its properties, title handles, position, add row / column, remove node), the rows (the list with a drag handle and a remove button before each item; a row's values and properties, its handles and their attach policies, insert / move / remove), the fields (the list; a field's label; insert / move / remove for an authored field list, greyed out with the reason for fixed fields), the cell (the value), the lines (the list of the connections at the card's handles; a line's label, line type, color, thickness, dash, markers, animation, its route with its anchors, the two ends, remove). A disabled tab, action or button keeps its reason as its title.

**On the card** (`TableCard.jsx`) every part takes the focus (a head field and the description focus a `prop`, a field header a field, a row a row, a cell starts typing), and a focused row or field shows a `CardToolbar` (the shared `.doc-button-group`): a grip that drags the item among its siblings with the pointer (the drop place drawn on the card), insert before / after, move, remove; what the schema does not allow is disabled with `reasonFieldListFixed` as its title. **The toolbar of a row stands on the top edge of the row**, a few pixels into it so the two read as one: never over the words of the row or over the cell typed in it.

**A text is typed with the host's control** (`config.components.EditableValueComp`), **or, where the host injects none, with a plain one of the framework's own** (`TextPlain` of `DiagramValueControls.jsx`, to the same contract: every keystroke reaches the draft, Enter ends a text of one line, Escape puts back what it was), so a diagram drawn outside a doc page, in an app, is typed in all the same. A control drawn before its canvas shows it takes the focus as soon as it can.

**Rows, columns, handles.** Rows are inserted at an index, moved and removed (`rowInsert`, `rowMove`, `rowRemove`); columns of a generic table likewise (`columnInsert`, `columnMove`, `columnRemove`, `columnLabelSet`), the values of a removed column dropped from every row. The handles of any node are added, moved, turned and removed in the mode of its handles ([The handles of a node](#the-handles-of-a-node)); on a row, a handle is also switched per side (`handleSideSet`; the **+** at the row edges adds one), with the reroute-or-detach rule above.

**Arranging.** `arrangeApply` writes what an [arranger](card-diagram-arrange.md) answers into the draft as one step. The arrangers a component offers come from its node registry (`arrangerList`).

**Connections.** A click on a handle rotates the selection through the connections attached to it and back to none (`handleClick`), keeping the card selected. A drag from a handle starts a new line (`connect` interaction; let go on the empty canvas, it opens the create panel there, offering what can take it: [A line let go where nothing takes it](#a-line-let-go-where-nothing-takes-it)) unless a connection at that handle is selected, or the handle takes one line and has it: then the drag detaches that end and carries it (`detach`), drawn by the custom connection line from the line's other end. React Flow's edge anchors move an end (`reconnect`); a free end is a hidden point node whose dot can also be dragged, snapping to the nearest handle within reach on drop. Every drop goes through one validation (`endpointAttachReasonGet`: direction, same handle, attach policy), and a drop that is refused or lands on nothing leaves the end free where it was dropped (`connectionEndpointSet`). **A line carried by one end and dropped on a handle that takes only its other end moves that other end there**: picked up where it leaves a row and dropped on a row taking arrivals, the line has a new target, which is what the gesture means. A new line is oriented so that it leaves a handle that can send and enters one that can receive (`connectionOrient`). `connectionSet` changes the presentation fields; `connectionRemove` deletes.

<a id="working-inside-a-thing-selects-it"></a>**Working inside a thing selects it.** The content of a node and the node itself are not two contexts to switch between: a click anywhere in a node makes it the thing selected (its frame, its resize handles, its edit card, its row in the tree of the panel), **also a click its content keeps for itself**, such as a value of a component in a card opened for typing (a formula, a field of a Zoom card), which stops the click before the canvas sees it. `DiagramNode` takes the click before its content (`onClickCapture`), and only when the node is not selected already, so a click on a part of it (a row, a cell, a handle) still goes where it goes. The same holds for a line: a click on its label selects it. So the author never hunts for the edge of a card to reach its settings, and the panel always shows where the author is. With Shift or Ctrl/⌘ the click puts the node in or out of what is selected instead, and its content does nothing with it ([Selecting](#selecting)). Escape steps out as everywhere: the value open, then the node, then nothing.

<a id="the-selection-and-resizing"></a>**The selection and resizing.** The node selected is marked by one frame on its box (`data-selected`, `--doc-vis-focus`), for every kind, and has **resize handles** on that frame: four corners (both dimensions, or the one resized; greyed out where nothing is) and a bar a little outside the middle of each edge of an axis resized (one dimension). Which axes, which handles, what each does and why one is greyed out is one policy for every node, under the rule of selecting and what may be changed here ([Resizing](#resizing)); a kind whose box follows what it holds lists its **size modes** (`contract.sizeModeList`, [Size modes](#size-modes)), and the edit card switches between them (**Size** › **Box**, in the kind's words, with a number for each axis the mode gives, its note under them; `nodeSizeModeSet` writes the box the node has as drawn, so nothing moves); the text of the parametric canvas has `fit` (its default) and `wrap`, a card holding a component all four. What is read must wrap as what is typed: an editable field breaks long words by itself, so the read words break them too, else the lines seen while typing vanish once the field closes and the words run out of the box and its fill.

**Creating.** A double-click on empty canvas (or the bar's **+**) opens the create panel (`DiagramCreatePanel.jsx`), a searched list of the create entries of the node registry of the component (`nodeRegistrySearch`): its kinds that have a create entry, and a connection with two free ends. The chosen node gets the panel's position and is selected. A line drawn out of a handle and let go on the empty canvas opens the same panel there, offering what can take the line ([below](#a-line-let-go-where-nothing-takes-it)). **The panel is not clipped by the canvas**: it stands in the top layer of the browser with a corner on the point it was opened at (the node `DiagramCreateNode` is that point, a pixel, and holds an `AnchoredPopover` with `placement: 'corner'`, `isTracked`, `isShownFirst`: [the shared surface of inline overlays](../../../main/doc_page_impl_popup.md#inline-tooltips-and-dropdowns)), at the scale of the screen whatever the zoom, following the point while the canvas moves, and turned about it only at the edge of the window; near an edge of the viewport it reaches beyond it. The command panel of the switch layer (`SwitchCommandPanel`, a right-click or the **+** of the bar while reading) stands the same way. A popup opened from inside one in the top layer stands there too (the page's slash menu does). Its field is a text of the page with the page's **slash mode** ([Beyond the document editors](../../../main/doc_page_impl_edit_slash.md#beyond-the-document-editors)): `/` names what the panel offers, the actions then the kinds (`/note`, `/table`), in the page's slash menu, and the panel's list steps aside meanwhile; with the slash mode off a `/` is only skipped by the search. Where a feature says what words make (`createTextGet`), the words typed are listed first, so Enter makes them a text at that place.

<a id="sources-of-the-create-panel"></a>**Sources of the create panel.** A host may offer things to add that are neither kinds nor objects of the page, found by the text typed: `config.createSourceList`, a list (kept the same across renders) of `{ id, label, placeholder?, isBeforeKinds?, search(text), choose(entry, position, editor) }`. `search` answers `{ entryList: [{ id, label, description?, icon? }], note?, actionList?: [{ id, label, run() }] }`, at once or as a promise; it runs a moment after the typing stops, and an answer that comes after a later search began is dropped. The entries stand under the label of their source (above the kinds with `isBeforeKinds`), each under an id of the panel's own (`source:{source}:{id}`): `choose` is given the entry as listed, **the id the source answered as its `entryId`**, the words typed marked in them; `note` is a line under them (why there are none, how old they are) and `actionList` buttons beside it, after which the search runs again. `choose` adds the entry with the commands of `editor.store` through `editor.change`, at once or when a promise ends, so what it adds is validated and undone like any change; a failure is the message of the editor. For a line let go on the canvas a source answers with `connectSearch` instead, and its `choose` is told the line ([below](#a-line-let-go-where-nothing-takes-it)). The engine knows nothing of what a source offers: db-migration-tool offers the tables of a database, read from the database when one is chosen.

**What words typed make, said by the host.** Words typed in the panel without `/` are listed first as a text of their own where someone says what they make there: a feature (`createTextGet` of its session), else the host, `config.createTextGet(target, editor)`, answering `{ label, take(text, position) }` or nothing (`target`: `{ kind: 'canvas' }` on the empty canvas). Enter then calls `take` with the words and the place, and the panel closes; what `take` makes is the host's (a note of its own, a thing of its application), added with the commands of the store or by its own data.

**The panel serves a viewport of scenes too**: the [commands of a scene](card-diagram-flexible-switch.md#commands) open in it, with an editor that has no store (no kinds, no objects, only `createClose`, and `scene: { path, go, edit }`), under the heading and with the words of the field the scene gives (`heading`, `placeholder`, `ariaLabel` of `DiagramCreatePanel`). An action may be **greyed out** (`isDisabled`, `reason` said in the place of its description): listed, not taken. Opened at an action (`actionIdInitial`) that asks nothing, the panel does it and closes.

<a id="actions-and-states-of-the-create-panel"></a>**Actions and states of the create panel.** A host may offer entries that do something rather than add one thing: `config.createActionList`, a list of `{ id, label, description?, icon?, keywordList?, targetKindList?, start({ position, editor }) }`, drawn under the heading *Actions*, found by the text typed like the kinds. **An entry is offered only for what it acts on** (`DiagramCreateTarget.js`): the panel has a target, the empty canvas for a double-click (or the bar's **+**), or the thing right-clicked (`node`, `line`, `selection`, or a feature's own kind); the engine and the features build their entries for the target they are given (`createActionListGet(target)`), and an entry of the host says the kinds of target it is for, `targetKindList`, `['canvas']` when it says nothing, since an action of this panel makes something at a place. So a right-click on a card never offers what makes a box or picks files on the empty canvas as if it were done to the card; a host offering an action for a card says so (`targetKindList: ['node']`). **An entry naming the kind of what is right-clicked is made for a right-click there**, and opens its panel even where the engine has nothing to offer (a draft whose structure is given: no depth, no Delete; the empty canvas, which has a panel of a right-click only where a feature offers something or the host made an entry for it: `createActionListMadeFor` of `DiagramCreateTarget.js`); an entry saying nothing is of the panel of a double-click alone. **An entry may narrow what it acts on** (`targetIs(target, editor)`: a step of a pipeline, not its column, as the draft says now) and **say why it cannot be done there now** (`reasonGet(target, editor)`: listed greyed with the reason, never hidden). The words of the panel of a right-click are the host's where it says them (`config.createWordsGet(target, editor)`: `{ heading, placeholder }`). The engine's own entries for a thing right-clicked: its handles, its depth, its label (a line), and **Delete** last (a thing drawn as one unit is deleted from its right-click menu, as anywhere in the page; asked as Delete asks, by the editor or by the host, `config.removeAsk`). An action whose `start` answers a **state** puts the panel into it, and the panel then asks for what the action needs, one state at a time: a state machine the host runs, which the panel only draws.

```text
state   { id, label,                 what the panel is doing now
          placeholder?, search?(text) → { entryList, note?, actionList? }   what is offered, as a source answers
          isMulti?, commitLabel?(count), commit?(entryList, api)             entries ticked, then taken together
          isText?,                                                           the text typed is the value
          choose?(entry | { text }, api) }                                   one entry taken, or the text
choose, commit   → another state (the next thing to ask: a series of parameters), 'back' (the state
                   before), or nothing (done: the panel closes); at once or as a promise. api: { position, editor }
```

- **The panel says which state it is in**: a line over the field names the states entered, the last one strong, with a button leaving it. Escape does the same after emptying the field; leaving the first state goes back to the list (or closes the panel, when it was opened in that state).
- In a state of several (`isMulti`) a click or Enter ticks an entry, and the button at the foot (or Ctrl/⌘ + Enter) takes what is ticked; in a state of one, a click or Enter takes the entry; in a state of text, Enter takes what was typed.
- What `choose` or `commit` throws is said in the panel, which stays as it is, so a refusal loses nothing ticked.
- A host opens the panel in the state of an action with `editor.createOpen(position, { actionId, param? })`, or from outside the editor with `config.createRequest { actionId, key }` (a new `key` asks again): at the middle of the canvas. `param` reaches the action's `start({ position, editor, param })`: what it was opened for (the line [let go on the empty canvas](#a-line-let-go-where-nothing-takes-it)). An action `isHidden` is opened so only, never listed.
- A state may start with words typed (`queryInitial`): what is offered for them is listed at once, the words chosen, so typing replaces them.

The states know nothing of a diagram and the panel nothing of what they ask for: db-migration-tool's *Add tables* is one state of several over the tables of a database, whose commit reads them and places them with `graphSet`.

**A graph made by a generator.** `DiagramEditStore.graphSet({ nodes, connections }, { selectId? })` replaces the nodes and the connections whole, as one step of the history: for whoever makes a piece of graph outside the editor (a source of the create panel bringing a card with its lines, a diagram made again from its data) and answers for what it leaves out. It goes through `changeApply`, so an invalid graph is refused with its reason and an undo puts everything back.

<a id="a-line-let-go-where-nothing-takes-it"></a>**A line let go where nothing takes it.** A new line drawn out of a handle and let go where no handle is (the empty canvas) opens the create panel at that place, **for the line** (`create.connect`, `DiagramConnectCreate.js`): a line over the field names the card it comes from (*From Start: what the line goes to*; *Into …: what the line comes from* for a line drawn back out of a handle taking arrivals), and the panel lists only **what can take the line**: the kinds of the registry whose new node (`nodeCreate`) has a handle taking the end the line needs, by the rule every drop follows (the handle's direction, `handleRoleAccepts`; a line out of a handle of both ways leaves it, as `connectionOrient` orients a new line), the cards of components and the objects of the page (a handle in, one out), and what each source of the host answers for the line (below). Nothing else: no action, no words made a text, no component asking for its object first, no line with two free ends. What is chosen is made where the line was let go, moved so that its handle taking the line stands on that point (`connectPlaceOf`: its box from the size written, else what its kind reckons before it is drawn, `sizeEstimate` or `sizeDefault`; a handle on a header or a row is reckoned at the head of the card), and the line is drawn to it from the handle it left (`DiagramEditStore.connectJoin`) **in the step that made the node**: one undo takes both. The handle taking it is one of that way only (*in* for the end of a line) before one of both ways, and of those the one on the side facing where the line comes from (`connectHandlePick`). The node is selected, its edit card open. Escape, or a click outside, drops the line; when nothing can take it, or the line is let go beyond the edge of the canvas, the panel does not open and the line is dropped, as before.

- `connect` is `{ from: { nodeId, handleId }, position, roleList, fromPoint?, fromNode? }`: where the line was let go (units of the canvas), the ends a new node may take (the first preferred), where the handle it leaves stands, and the node it leaves as written, which a source reads to answer for the line in its own terms.
- **A source answers for a line** with `connectSearch(text, connect)`, answering as `search` does; a source without it is not listed for a line. Its `choose(entry, position, editor, { connect })` makes the node as for any entry (at `position`, that point) and may answer `{ nodeId, handleId?, label? }`: the node made, the handle to take the line, the words of the line's label (`''`: a label with no words, its box ready to type in). With no answer the engine joins the line to the first node the choice made that takes it. A choice ending in a promise has its line drawn when the promise ends, as a step of its own.
- **The engine reads handles only.** A host whose model says more (what may follow what, what a line between two of its things carries, how it is named) says it in what its source answers, never in the engine ([Read this first](card-diagram.md#read-this-first-no-applications-meaning-in-the-framework)).
- An end of a line already drawn, moved and let go there, keeps a free end where it was let go ([Connection lines](card-diagram-connection-line.md)); in a draft whose structure is given it is taken away ([A draft whose structure is given](#a-draft-whose-structure-is-given)). The panel opens for a new line only.
- **A host may take the gesture whole**, before any of this: `config.connectEmpty({ from: { nodeId, handleId }, position, connectionId?, role? }, editor)` is called first (`connectionId` and `role` when a line already drawn was moved) and answers `true` when it took it; nothing else happens then. It may open the panel there in a state of its own, given what it needs (`editor.createOpen(position, { actionId, param })`, [the actions and states of the create panel](#sources-of-the-create-panel)): a search of the rows of a card already drawn, whose choice draws the line to one of them.
- `position` is where the pointer was let go, in units of the canvas (`connectEnd(state, pointer)`: the end React Flow answers, `state.to`, is in pixels of the pane, which are units of the canvas only at zoom 1); a free end is placed from the pointer too.

**Removing a node** detaches its connections (free ends where its handles were) and deletes the node; nothing is refused for being connected. A background drawn around it (`around`) no longer frames it, and one that framed it alone keeps the box it has, written as its own place and size; a container holding it lets it go, and a container removed leaves what it held where it is drawn ([A container](#a-container)) (`DiagramEditStore.nodeRemoveWrite`, which a feature removing a node of its own uses too).

<a id="removing-what-is-selected"></a>**Removing what is selected.** **Delete** or **Backspace** takes away the one thing selected (`editor.removeAsk`, `DiagramRemove.js`), as the edit card's *Remove* does. When other things depend on it, it first says what goes and what becomes of each, beside the thing (`DiagramRemoveConfirm.jsx`), and nothing happens until the author answers:

<!--renderComp=DiagramText-->
```text
╭──────────╮   ┃ 🗑 Delete "Target"?
│ Target   │   ┃  • 1 line keeps a free end where it was attached
╰──────────╯   ┃  • 1 block drawn around it frames what else it framed
               ┃  [Delete]  Cancel     Ctrl/⌘ + Z takes it back
```

| Selected | Delete takes | Said first when |
| --- | --- | --- |
| a card (its own tab: its properties, a head field) | the card | lines are on its handles; a background is drawn around it |
| a row of a card | the row | lines are on its handles (they keep a free end) |
| a field (a column) of a card whose fields are its own | the column | rows have a value in it |
| a line, by itself or of a card | the line | never |
| an anchor of a line | the anchor | never |
| a node handle open in the mode of its handles | the handle | lines are on it: which move to another handle of its part, which keep a free end |
| what a feature selects (a group, a layout, a node it places, a thing open in a mode) | what the feature says (`removalGet` of its session) | the feature says |
| many things at once ([Selecting](#selecting)) | each of them, as it would alone (a feature answering for its own), as one step | anything depends on any of them |

- **One thing, the deepest selected.** A cell is typed, not removed; a list of a collection takes nothing, so after a row is removed (the path then is the list of rows) a second Delete does not take the card; a key held down takes nothing more; a draft whose structure is given takes lines alone; a standalone card nothing.
- **The question** has the focus: Enter (or its Delete) takes it away, Escape, Cancel or a pointer going down elsewhere gives up. It stands where the edit card would, which hides meanwhile. It is the state of the editor (`store.removal`), never a step; the removal is one step, undone by Ctrl/⌘ + Z.
- **A feature answers first** (`removalGet(removal, editor, options)` of its session: another removal, null for nothing, undefined when it is not its own): the parametric canvas takes a node of a group with its member and says what was placed from it, a group, a layout or a locator focused, and the reference point or the line of a locator open in a mode ([Modes of a thing](card-diagram-parametric-canvas.md#modes-of-a-thing)); the switch layer the scene, view, mount or tab focused in the tree of scenes, asked of it alone (`removeAsk({ sessionId })`) from the tree. A tree of the panel takes Delete on its row too (`onItemDelete` of `DiagramPanelTree`).

Escape first gives up a question of a removal, restores the active cell, then closes the create panel, then drops the last segment of the path. It never saves or cancels the block session. Save (or Ctrl/Command + Enter) submits and Cancel discards. For an asset-backed block, **Save to > Inline YAML** replaces the reference with the draft without writing the asset; the default **Asset item** target follows the object's save policy and leaves the document unchanged.

The card tab's **Remember** captures the current canvas coordinates in `position`; while remembered, dragging updates those coordinates in the draft (read a frame after the drop, when the last position change has reached the canvas store). Clearing it returns the node to `auto`. **Locked** captures the position and sets `isPositionLocked`, preventing dragging in both edit and read views. The camera is transient state scoped to the document block, kept across the edit-to-read remount without rewriting `viewport.view`.

### Selecting

Two things are kept apart (`DiagramSelect.js`): **what may be selected**, a property of the diagram, and **how the pointer works on the empty canvas**, the habit of whoever edits.

**What may be selected** while editing, how many things at once and by which gesture is a rule written in the diagram and changed in its card (**Selecting**, in the card of the diagram when nothing is selected); a host may put its own over it. One grammar for both:

```yaml
select: many                     # a word: none (nothing), one (one at a time), many (the default)
select:
  count: 5                       # none | one | many | a whole number: the most at once
  node: all                      # the gestures that select a node: all | none | a gesture | a list
  line: click                    # the same for a line (the default: a click alone)
  type: { color-block: none }    # a node type of the registry: its own gestures, over node's
```

The rule an editor reads is three layers, each over the one before (`diagramSelectPolicyOf`): the framework's default, the diagram's `select`, the host's `config.selectPolicy`. A value the data cannot hold is refused by the validation, naming it (a gesture, a count, a node type the registry does not know; a key of the pointer, naming the setting it is); a host's wrong one is said in the editor and dropped. The rule is of editing: while reading nothing is selected.

**How the pointer works on the empty canvas** is three keys of the component config of every diagram component (a block of scenes too), each a choice of the settings, as `DiagramResizeCorner` is (`diagramCanvasPointerDefineList`, read by `diagramCanvasPointerOf(config.compConfig)`); a host that gives none has the defaults:

| Key | Values | |
| --- | --- | --- |
| `DiagramCanvasDrag` | `pan` (the default), `box` | a plain drag from the empty canvas: the camera moved, or a box of selection |
| `DiagramBoxLeftToRight` | `inside` (the default), `touching` | what a box dragged from left to right takes |
| `DiagramBoxRightToLeft` | `inside`, `touching` (the default) | what a box dragged from right to left takes |

Whatever a plain drag does, the other is a key away, the same keys either way: **Shift + drag draws a box**, **Space + drag (or the middle button) moves the camera**; Ctrl/⌘ held as a box starts adds to what is selected.

| Gesture | Where | What it does |
| --- | --- | --- |
| `click` | a click on a thing, or on its row in a tree | it alone becomes the selection (a part of it focused, as ever) |
| `toggle` | Shift or Ctrl/⌘ + click on the canvas; Ctrl/⌘ + click in a tree | it is put in or taken out; its content does nothing with that click |
| `range` | Shift + click, Shift + ↑ ↓ in a tree | the rows from the one last clicked, as laid out |
| `box` | Shift + drag from the empty canvas (a plain drag, where `DiagramCanvasDrag` is `box`); Ctrl/⌘ + A for everything | what the box takes, as it is dragged |

<!--renderComp=DiagramText-->
```text
 left to right: inside it whole     right to left: what it touches
 ┌─────────────────┐                ┌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┐
 │  ┌───┐    ┌─────┼──┐             ╎  ┌───┐    ┌─────╎──┐
 │  │ A │    │ B   │  │             ╎  │ A │    │ B   ╎  │
 │  └───┘    └─────┼──┘             ╎  └───┘    └─────╎──┘
 └─────────────────┘                └╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌╌┘
 A is taken, B is not               A and B are taken
```

- **Which way is which** is the convention of CAD programs (window and crossing selection) by default, and the setting's (`DiagramBoxLeftToRight`, `DiagramBoxRightToLeft`). A box is drawn only where it can take something (the count allows many, some kind is taken by a box: `selectBoxIsAllowed`) and no feature keeps the drag (a tool armed); elsewhere the drag moves the camera, as while reading. A press the box takes is kept from React Flow (its default prevented, so no mouse press reaches its pan); every other press is React Flow's, which pans.
- **A thing no gesture of many reaches** (`toggle`, `range`, `box`) is never one of many: it is selected alone, by a click, and a list of several leaves it (a line selected, then a card Shift-clicked: the card alone). With one at a time no gesture of many acts, with none no gesture selects anything; a value typed in place is still typed. A gesture refused says why, in the editor (*A line is selected by a click on it alone*), and changes nothing; so does a count reached.
- **A card's own parts** select their card by a click, a part reached by the keyboard as it takes the focus; never by the press of the pointer, so a press on one of many keeps them for a drag.
- **A node no click selects is not grabbed either** (a backdrop of `type: { color-block: none }`): while editing it is as the empty canvas, a drag on it drawing the box (or moving the camera) and a click on it letting go of what is selected. What it holds that is typed in place is still typed.

<a id="selecting-many"></a>**Many things at once** are one path, `selection(node:a, node:b)` (its keys are those of `DiagramDepth.js`), so the selection is still one state: what is gone leaves it, one left is that one's own path, Escape steps out to nothing, and it is never a step of the history.

| | Many selected |
| --- | --- |
| the canvas | each framed as one selected (`data-selected="many"`), no resize handles; a line marked, without its route controls |
| a drag | one of them drags them all (React Flow's own selection, given only to those that move), their places written as one step; a node placed by a rule (a member of a parametric group), held by a container, locked, or drawn around others stays. A node dragged that is not selected becomes what is selected |
| the edit card | beside the box of them all, or docked: the list of them (a click selects one alone, its button takes it out), **Line up** (by an edge or a middle, spread with equal gaps: the nodes whose place may be written, those placed by the layout getting their place written), **Style** (a key every one of them draws, one value for all; *differs* where they do), **Depth** (front, forward, backward, back, their order among themselves kept), **Delete**, **Select none** (`selectionCardModelBuild`). None where the structure is given |
| a right-click on one of them | the same actions in the panel of a right-click, and those of a feature (`createActionListGet({ kind: 'selection' })`: the parametric canvas makes a group of them) |
| Delete | each of them, a feature answering for its own, said as one question and run as one step (`diagramRemovalManyOf`) |
| Ctrl/⌘ + ] [ | their depth, together |

A command of many is one step through `stepJoin(run)` of the store: every change inside it takes one group key of the history, whatever command makes it (a feature's too), so an undo takes them all back. The store answers the rule and the list (`selectPolicy`, `selectKeyList`, `isSelectMany`, `selectManyHas(key)`, read per thing), changes it (`selectKeyListSet`, `selectToggle`), and acts on many (`nodeMoveList`, `nodeStyleSetMany`, `depthMoveMany`, `selectDataSet`).

```text
DiagramSelect.js        pure: the grammar of select (selectDataNormalize, selectDataCompact), the rule of an
                        editor (diagramSelectPolicyOf), which gesture selects what, the list of many; the
                        settings of the pointer (diagramCanvasPointerDefineList, diagramCanvasPointerOf);
                        the box and what it takes (inside, touching, a line by its points); lining up and
                        spreading
DiagramBoxSelect.jsx    the box over the canvas: the pane's pointer (the press it takes kept from React
                        Flow), Shift, Space, Escape
DiagramEditPath.js      the root selection: resolved, redirected, formatted (selectionPathOf)
DiagramEditCardModel.js selectionCardModelBuild; the section Selecting of the card of the diagram
DiagramRemove.js        diagramRemovalOfKey, diagramRemovalManyOf
DiagramPanelTree.jsx    many rows (onItemToggle, onItemRange, selectedKeyList)
```

### A draft whose structure is given

**A diagram made from data is not the reader's to rearrange**: its cards are the tables of a database, its rows their columns. Its draft is opened with a **scope** (`new DiagramEditStore(raw, kind, resolve, registry, scope)`, `config.editScope` of `DiagramVisualEdit`; a scene edited in place gives it: [card-diagram-flexible-switch.md](card-diagram-flexible-switch.md#a-scene-edited-in-place)), and the editor is then one of values and lines:

```text
scope
  isStructureFixed       the nodes, their rows, fields and handles, where they stand and how they look
                         are what they are
  fieldIsEditable(node, rowId, fieldId)    which values may change (never one whose definition says
                                           isReadOnly); every one when absent
  react(value, before)   after every change, what follows from it in the terms of whoever the diagram
                         is of: the draft to hold instead, validated and recorded with the change as one
                         step, so an undo takes both back
```

| with `isStructureFixed` | |
| --- | --- |
| a card | no toolbar of a row or a field, no handle adder; a cell is typed only where its value may change, and reads as when reading elsewhere (a click on it reaches its row) |
| the canvas | no node is moved, no route drawn by hand; a line is drawn between two handles, moved by an end, and **taken away by letting an end go off every handle** (no free end is left); a new line let go on the empty canvas is offered what the host's sources answer for it, no kind |
| the edit card | of values alone (`cardModelFixedBuild`): no tabs, no path; for a row or a node, the values that may change and those its data declared to say (a setting only shown); for a line, the two things it joins and its removal; for a node or a line, [the card its host draws](#the-card-of-a-line-drawn-by-the-host) where it draws one. **Nothing to change: no card** |
| the data of a node | given, but for what the scope lets the host keep there (`nodeDataIsEditable(node, keyPath)`, set by `nodeDataSet`): what the scene stands for, held on one of its nodes (db-migration-tool: the rule of the column a scene draws, on the label of its way), each change a step, followed by `react` as any |
| the bar | undo, redo, Save, Cancel; **+** only where the host offers something (`createSourceList`, `createActionList`), and the panel of a double-click offers nothing else |
| a right-click | what the host made for that thing: its entries of `createActionList` naming its kind (`targetKindList`), narrowed by `targetIs`, greyed by `reasonGet`; nothing of the engine's (no depth, no Delete) ([Actions and states of the create panel](#actions-and-states-of-the-create-panel)) |
| Escape | lets go of what is focused at once (there is no path to step along) |

<a id="the-card-of-a-line-drawn-by-the-host"></a>**The card of a line drawn by the host.** A line of such a draft often stands for something the host knows better than the editor (db-migration-tool: the rule a column of a check action is compared by, its way, its steps, why it is not compared). The host draws its card: `config.lineCardGet(connection, editor)` answers `{ title, kindLabel?, width?, render() }` (or `null`: the card of the editor), and the edit card, beside the line as ever, holds what `render` draws, `width` its width in pixels. What the host's card changes goes into the draft through the commands of `editor.store` inside `editor.change`, so it is validated, undone and followed by `react` like any change; **a value of the line itself** is kept in its data: `store.connectionDataSet(connectionId, key, value, { groupKey? })` (`connection.data.{key}`, `undefined` takes it away), which a draft whose structure is given takes too, since its lines are its own. A click on a line or its label focuses the line, so its card opens there, once the edit is entered (a scene edited in place: by the pencil of its bar; a click on a scene being read starts no edit). **A node of such a draft has a card its host draws the same way** (`config.nodeCardGet(node, editor)`: `{ title, kindLabel?, width?, render() }`, or `null`: the values its data declares), beside the node; what it changes is written as a line's is, a value the host keeps in the data of a node through `store.nodeDataSet` where the scope lets it (`nodeDataIsEditable`). A host whose own command changes what the draft is of (the thing removed) leaves the edit as Cancel does: `editor.editCancel()`.

What a host may also say in `config`: `editLabel` (the word of the bar), `editSelect` (`{ nodeId, rowId?, fieldId?, propId?, connectionId?, isCell? }`: what is focused as the editor opens, its value typed or its menu open with `isCell`), `onEditRest(report)` (nothing is focused any more), `viewInitial` and `onViewChange` (the camera handed over, and told of: a canvas taking the place of another). The canvas api of the editor (`editor.canvas.current`) reads and moves the camera too (`viewportGet()`, `viewportSet(view, { duration })`, a promise): a host going into what a card shows moves the camera onto the card, then hands the camera it reached, mapped into what the card shows, as the `viewInitial` of the canvas taking its place. A camera handed over may say where its canvas stood on the screen (`viewInitial.origin`, `{ x, y }`), and `onViewChange(view, origin)` says it of this one: the canvas taking it moves it by how far it stands from the other once its place is known, so what was on the screen stays where it was whatever bar or border stands around either. The camera of a canvas is remembered under its block (`sourcePath`, `blockIndex`) and the source store of its page (`diagramViewStateGet`, the store told apart by identity) for a viewport of the same size: a host drawing one diagram read and edited in one place gives both the same height and the very same source store object; one built per mount makes every editor open fitted, with no error.

<a id="a-host-without-an-edit-card"></a>**A host without an edit card.** `config.isEditCardShown: false` draws no edit card beside what is selected: the selection, its frame, its resize handles and every gesture stay. It is for a host whose things are changed on the canvas alone and by menus of its own (the properties the card would offer mean nothing to its reader); a component in a card is still edited in place and by the modes of the group over it. A function of what is selected (`(display) => boolean`, the display of the path: `principal` node, connection or selection, its ids) shows it there alone: a host whose cards are its own things and whose lines are the diagram's shows the card of a line (its type, color, thickness, dash, arrows, label, route) and none of a card (`display => display.principal === 'connection'`).

<a id="handles-drawn-near"></a>**Handles drawn near what is worked with.** `config.handleShown: 'near'` (the default `always`) draws the squares of the handles, while the diagram is edited, on the card under the pointer and the one selected, on every card while a line is drawn (from a handle, or an end of a line carried), and wherever a line ends (a line ends at the outer side of its square, and would stop short of the card without it); elsewhere they are there, not drawn. For a canvas of many cards whose handles are the same on every card (a board), where a square on every side of every card would be noise. Read, a handle's square follows `isMarkerHidden` as ever.

<a id="a-host-asking-before-removing"></a>**A host asking before removing.** `config.removeAsk: 'host'` (the default `editor`) takes what Delete removes out of the draft at once, without the question of the editor (*Delete "file-1"? 1 line keeps a free end…*, DiagramRemoveConfirm.jsx): the host, which answers each change of the draft ([A diagram whose holder writes at once](#a-diagram-whose-holder-writes-at-once)), asks its own question about what it keeps (gone for good on every device, the lines ending at it with it) and puts the diagram back until it is answered. Two questions for one Delete would ask the same thing twice, the first in words that are not the host's (an undo the host does not have).

### A diagram whose holder writes at once

The editor keeps a draft and a holder saves it: a block of a document on **Save**, an app keeping its drawings on its own save. **A holder may as well keep nothing as a diagram at all**: an application whose things live in a store of its own (each thing its own record, written at once, changed by other people or devices meanwhile) makes the diagram from them and answers every change of it. Nothing of the engine is changed for it, and no mode is added: it is the same editor, held another way ([what is put into a diagram is a delegate](card-diagram.md#read-this-too-what-is-put-into-a-diagram-is-a-delegate), applied to the diagram as a whole).

<!--renderComp=DiagramText-->
```text
the holder's things ──► a diagram made of them (a generator) ──► DiagramVisualEdit, open all the while
        ▲                                                             │ editDraftChange, at every change
        │                                                             ▼
   written at once  ◄── what changed, each answered by the holder ◄── the draft compared with what was given
        │
        └─► made again (its own write, or someone else's) ──► store.graphSet(…), then store.historyClear()
```

- **Each change is reported at once** (`editDraftChange`); the holder compares the draft (`editor.store.value`, the editor it is handed in `renderContent`) with the diagram it gave, and answers each difference in its own terms: a node moved or resized, put into a container or taken out, removed, the data of a card changed. A change it refuses is undone by giving its diagram again.
- **What the holder says replaces the graph** (`graphSet`, validated like any change) when no gesture and no typing is going on (`store.interaction`, `store.cell`, `store.compEdit`); a node keeps its place unless the diagram given says another ([the canvas follows the draft](#history)).
- **There is no session to take back**: the history is dropped after each change answered and each graph given (`historyClear`), the bar of the editor is given no place of the page (its `DocEditBlockFloatContext` element hidden), and what the editor would say beside Save is read from `store.message`.
- **A removal is a request**: the holder gives its diagram again and asks its own question, where what is removed is gone for good.
- **Files** given to a component of a card are held by the page until the holder keeps them its own way (`asset-pending:…`, read with `assetFilePendingGet`): it sends each where it keeps files and writes the name it gives it into the card's data; files given to the empty canvas may be taken before the canvas hears of them (a drop or a paste the holder captures), the component chosen by the same rule (`cardCompFilePlanOf`).
- **Read**, the same diagram is drawn by the reading canvas (`DiagramERView`), its source replaced as the holder's things change.

#### What the holder is making

**A holder writing at once draws what it has asked to make before the write answers**, so a set of things made together (a card and the lines joining it to others) appears together, at once, rather than one after another as each write is answered. Such a node says so: `pending` (`DiagramNodePending.js`, checked by `diagramNormalize`):

```yaml
- id: card-k3f9x2           # the key the holder asked for: the node keeps its id once it is made
  renderer: { type: card-comp }
  pending:
    state: unconfirmed       # making | unconfirmed | failed
    message: No answer yet: it may be made or not
    actionList:
      - { id: check, label: Check again }
      - { id: discard, label: Discard, isDanger: true }
```

| state | drawn | meaning |
| --- | --- | --- |
| `making` | a little faded, a dashed frame in the color of the selection, a turning mark | asked, not answered yet |
| `unconfirmed` | greyed out, a grey dashed frame, a warning | no answer in the time the holder waits: it may be made or not (the holder offers to look again) |
| `failed` | greyed out, a dashed frame in the color of an error, a warning | refused, or something it needs was not made |

- **Its mark** stands over its top left corner, inside it, at the size of the screen whatever the zoom (`DiagramNodePendingMark.jsx`): the turning mark or the warning, what the holder says (`message`, else *Being made…*, *Not confirmed yet*, *Not made*), and **a button for each action the holder offers**, a click answered by the holder (`config.nodePendingAction(nodeId, actionId)`).
- **It is not there yet**: not moved (React Flow's `draggable: false`), not selected by a click, not resized, not joined by a line, and what it holds takes no pointer. A holder does not report a change of it as a change of its things.
- **The holder takes it away**: made, the node is drawn as its thing (with the same id, the key the holder asked for: nothing jumps); discarded, it is gone. A line between things being made is the holder's to draw as it likes meanwhile (dashed, faded: its `style`).


### History

The history (`DiagramEditHistory.js`, `EditHistory`) is part of the engine, so every diagram and standalone card of every series has undo and redo, for every command the engine has and every command a series adds, without the series doing anything for it. It is recorded at the one place every change of the draft passes, `changeApply`: the state of the draft before the change (the YAML document, which is never changed in place once it became the draft, so an older one can be the draft again; the value; the text) and the state after it. `undo()` puts the previous state back, `redo()` the next; a draft put back is exactly what it was, comments and layout of the initial text included.

```text
a command  ->  changeApply(change, { groupKey })
                 clone the document, apply, validate (a refusal changes nothing)
                 record { stateBefore, stateAfter, groupKey } in the history
                 re-resolve the path
undo / redo    ->  the state before / after put back, the cell dropped, the path re-resolved
```

- **A step is one command**, except typing: the keystrokes in one cell (`fieldSet`, every keystroke reaches the draft through the field's input event), in a text field of the edit card (a label, a column label), and the drags of a color picker or a width field pass a `groupKey` (`field:node/row/field`, `column:node/field`, `connection:id/field`) and stay one step until the group is closed: by the cell ending (`cellEnd`, `cellCancel`), by the path moving elsewhere (`pathSet`), by a step of another key, by an undo. A value picked from a menu or a checkbox, and every other command, is a step of its own. A change that changes nothing is not a step, and a grouped step that ends where it started (a cell typed and restored with Escape) is dropped, so an undo always undoes something.
- **The selection is not in the history.** The path, the cell being typed, a gesture, the create panel, the save target and the camera are the state of the editor, not of the draft: changing them is never a step, and an undo re-resolves the path against the restored draft (`pathNormalize`, with the redirects of the path) instead of restoring a path. Undoing an insertion whose row is focused goes to the list of rows; undoing a removal leaves the path where it is.
- **Not during a gesture.** While `interaction` is set (a line being drawn, an end being moved, a node being dragged) undo and redo refuse, since the end of the gesture would write into the restored draft.
- **In the browser, with the session.** The history starts empty when the session opens with the data as saved (a new `DiagramEditStore` per session, also when the block's data comes from an asset item), lives in the store while the session lasts (the popup moves the editor and keeps it), and is dropped with the store when a save or a cancel closes the session. Nothing of it is written with the data, inline or into the asset item; a failed save keeps the session and the history. `historyClear()` exists for a host that keeps a session open across a write of its own.
- **The canvas follows the draft.** `DiagramERStore.sourceLoad(text, isDraft)` keeps the place of every node across a draft reload, unless the draft now gives the node another authored position (remembered, cleared, locked, moved, or undone): then the node goes where the draft says, and the position a drag left in `positionsTemporary` is forgotten. An undone move therefore moves the node back on the canvas.
- **A word typed is drawn elsewhere after a pause.** A keystroke reaches the draft, its history and the page at once (`changeApply(change, { isShownLater })`, from `fieldSet` of a typed value, a line label, a column label), and the field it is typed in shows it. What follows from it elsewhere waits until the typing pauses (`SHOWN_LATER_MS`, 300 ms) or ends (`cellEnd`, `cellCancel`, any other change, an undo): the canvas draws `rawShown`, not `rawDraft`, so the copies a repeat spawns and a line's label keep their words meanwhile; the canvas keeps its places (`DiagramERStore.placeHoldSet` while `isShownBehind`: a size measured as a label grows moves neither its copies nor what stands beside it, and is placed when the canvas catches up); the lists of a feature read a node as the canvas draws it (`nodeShownGet`, `connectionShownGet`: the tree and the graph of the parametric panel). The edit card shows the draft itself, since a field of it may be what is typed.
- **The keys and the bar.** The bar of the editor has **Undo** and **Redo** beside the dirty mark, greyed out when there is nothing to undo or redo; Ctrl/⌘ + Z undoes and Ctrl/⌘ + Shift + Z or Ctrl/⌘ + Y redoes, handled by the editor root first (`DiagramVisualEdit` `keyDown`, like Escape and Ctrl/⌘ + Enter) and stopped there, so no keyboard map of the page takes them. In a text being typed (a cell, a field of the edit card, the search of the create panel) the keys stay the browser's: the typing it takes back reaches the draft through the field's input event, inside the same step. A button of the bar returns the focus to the editor root after acting, so the next key reaches the editor (the bar is portaled).

What this history is not: the history of the document ([The Edit History](../../../main/doc_page_impl_edit_history.md)), whose entries are writes of the file; this one is within a session, on the draft, and never reaches the file. The save of the session is one entry there: after it, an undo of the page takes the whole session back ([Steps of a draft while it is edited](../../../main/doc_page_impl_edit_history.md#steps-of-a-draft-while-it-is-edited)).

The rules as an author sees them are in [Data diagrams](../comp-mdx/power-platform/comp-diagram-er.md#diagram-er-view) (Reading a diagram, Visual editing).

### The panel

The part of the visual editor under the canvas (`DiagramPanel.jsx`, its state `DiagramPanelStore.js`): **tabs** in its head, each a tree and a middle part, and **one properties column** for every tab. The engine knows no tab: the [parametric canvas](card-diagram-parametric-canvas.md#the-panel) brings **Structure**, a block of scenes brings **Scenes** ([card-diagram-flexible-switch.md](card-diagram-flexible-switch.md#the-scenes-tab)).

<!--renderComp=DiagramText-->
```text
[Scenes | Structure]  count  search  (the tab's buttons)  Edit card [In the panel | Beside it]  ˅
tree of the tab           │ middle part of the tab        │ properties of what is selected
(a paged tree)            │ (relations, as a small graph) │ (one column, every tab)
```

- **Who keeps it, who draws it.** The editor of a diagram keeps one of its own and draws it under the viewport (`.doc-vis-edit.has-feature-panel`). A host opening several diagrams one after another (the visual mode of a block of scenes) keeps one for all of them, gives it to each editor (`config.panel`) and draws it itself, so the tabs, their trees, pages, searches and scroll stay while another diagram opens. In the page the panel stands under the viewport and floats over what follows (nothing is added to the flow of the page); in the block popup it is docked at the bottom. It folds to one line.
- **Tabs** are registered by whoever brings them (`panel.tabRegister({ id, label, Icon, rank, Head, Body })`, answering their removal), before the first paint (a layout effect), so a panel kept by a host never shows a tab missing while an editor opens again. With one tab the head shows its name in place of the switch; the tab chosen stays chosen while it is away for a moment.
- **One selection, one column.** What can be selected is on the canvas (a node, a line, a feature's focus: the editor's path) or in a tab (an item of the Scenes tree): selecting on one side lets go of the other (`focusClear` of the sessions). The column shows the card of the first **card source** answering one (`panel.cardSourceRegister({ id, rank, cardGet })`): the canvas answers what is selected there, a host its own focus, and what it shows when nothing is selected (the scene on the canvas). Switching tabs changes neither what is selected nor its card.
- **Docked or floating** is the author's choice, kept in the browser for every diagram (`cardPlace`): docked, the card of what is selected stands in the column and no card floats beside the thing; floating, it stands beside the thing (a node on the canvas, a row of a tree) and the panel is the tree and the middle part alone. A folded panel lets a docked card float meanwhile. The head switches it, and so do the card's own buttons (`panelCardHeadActionListGet`).
- **The middle part** is a small canvas (`DiagramPanelGraph.jsx`): a diagram of icon nodes drawn without a canvas, at rest fitted to its box (never larger than its size, never below 0.7), the wheel zooming around the pointer and never scrolling the page, a drag panning, a button putting it back; its camera is the tab's, kept for the thing it is of.

### The paged tree

A tree of the panel can be huge: thousands of free nodes in a diagram, hundreds of scenes under one scene. One component draws every tree of the panel (`DiagramPanelTree.jsx`), given a **model** by its tab and keeping its state in a store of its own (`DiagramPanelTreeStore.js`); its rows are laid out by a pure function (`DiagramPanelTreeData.js`, tested without a browser).

```text
model   rootKeyList, itemGet(key), childKeyListGet(key), parentKeyGet(key), searchTextGet(key),
        isExpandedDefault?(key)       keys are strings, stable across changes of the data; a child list
                                      is asked only of an item laid out open (or while a search runs)
state   by key: open or not, its page, the filter of its level; the search; the page size (one choice,
        kept in the browser: 10, 20, 50, 100); the cursor of the keys; the scroll
```

<!--renderComp=DiagramText-->
```text
▾ ◆ Big overview
    ‹ [ 3 ] / 12 ›   41–60   20 ▾          the pages, the range, items per page
    ⌕ Find among them        240 in all    the filter of the level, the total
  ▸ ◆ Table 40
  ▾ ◆ Table 41                             open inside the page: its children under it
      ◇ cards     default
  ▸ ◆ Table 42
```

- **A page is a page of direct children.** An item open with more children than the page size lists them a page at a time, under a **pager row** (two lines: previous, the page typed, next, the range, items per page; the filter of that level and the total). What is opened inside a page is laid out inside it, so opening a child never moves another one to another page, and pages nest. The page of an item is kept by its key, as its being open is; a list that shrinks clamps the page to its last.
- **The filter of a level** narrows the children of that item alone; its pager row stays while it is typed into, even when what matches fits on one page (no jitter), and says how many match of how many.
- **The search** (in the head of the tab) narrows the whole tree: an item stays when it, or something below it, holds every word; what holds matches is open (an opening of the search, kept apart from the author's: emptying the search gives the tree back as it was); each level is still paged over what it keeps.
- **Revealing what is selected elsewhere** (a node clicked on the canvas, a scene chosen in a graph, a thing a command made): every item above it opened, the page of each turned to the next one down, a filter hiding it emptied, its row scrolled into view only when it is out of view. The search keeps the selected item in sight whatever it holds.
- **Rows in view only.** Rows are one height (a pager row two lines), so only the rows in view and a few around them are drawn; what one page draws is bounded by the page size.
- **Keys**: ↑ ↓ move the cursor over items (pager rows skipped), → opens or goes in, ← closes or goes up, Home, End, Page Up and Page Down (the page of the cursor's level), Enter as a click. What moving the cursor does is the tab's (Structure selects; Scenes focuses without opening).
- **Many rows**: a tab that selects many things (`onItemToggle`, `onItemRange`) has Ctrl/⌘ + click put a row in or out, and Shift + click (or Shift + ↑ ↓) take the rows from the one last clicked, as they are laid out (`treeRangeKeyListOf`); its rows of many are marked (`selectedKeyList`). A tab giving neither takes those clicks as plain clicks. Structure maps its rows to the things of the canvas (a group or a layout is selected alone), and Delete on a row of many takes them all.
- **A row dragged out** carries its key in a type its tab names (`dragTypeGet`): a scene dropped on the canvas becomes a link there.

## React Flow Boundary

```text
YAML / edit draft
	-> validate nodes, renderer capabilities, handles, and connections
	-> resolve automatic positions and dimensions
	-> generic node wrapper -> internal renderer or RegisteredComp
	-> measure declared anchors -> React Flow handles
	-> connection adapter -> built-in path or registered edge renderer

React Flow interactions (edit mode)
	-> onConnect / onConnectEnd / onReconnect / onNodeDragStop, the handle clicks
	-> the editor maps runtime ids back to authored ids and free ends to point nodes
	-> validated store commands on the YAML draft
	-> the draft is parsed again into nodes and edges (positions kept)
```

A free end is a hidden point node (`~end:<role>:<connectionId>`, type `visualizationPoint`) with one handle at its origin; the edge ends on it, and the edge draws the ring. Authored node ids may not start with `~`.

The node and edge objects handed to React Flow are plain and keep their identity while nothing about them changed: `DiagramERStore.nodeList` / `edgeList` are shallow observables of plain objects (the graph they are built from is a plain reference too), `applyNodeChanges` copies only the node a change names, and the canvas decorates each object once per flag set (`draggable`, `className`, `hidden`). A drag therefore re-renders the dragged node alone, frame by frame, and the card inside it is not rendered again (its `node`, `anchorRef` and `visualization` props keep their identity). A deep clone of the whole list per frame (`toJS`), which re-created every node object and made every card re-measure its anchors, is what made dragging sluggish.

A keystroke draws as little: the field and the node it is typed in (which grows, and React Flow reports its new size), and the edit card. Whatever draws (the editor, a node, a list of a panel) never reads the whole draft (`store.value`, `store.nodes`, `store.connections`), which is new at every keystroke; it reads what it needs as a computed compared by content, which notifies nobody when a word changes nothing it says: `nodeGet` / `connectionGet` (one computed per item), `handleConnectionCountGet` (the count drawn on a handle), `arrangerUnavailableIdList` (the arrange menu), and in the parametric session `section`, `nodeOutlineList`, `connectionEndList`, `lineList` and `treeItemList` (`computed.struct`). The context of the canvas (`DiagramRenderContext`) is one object while its parts are the same (`useMemo`), since a new one draws every node and line again; the dirty mark and the history buttons are a component of their own (`DiagramEditStatus`), so the first keystroke does not draw the editor again. Reading the whole draft there, and a new context at each draw, is what made typing in the source of a repeat lag letter by letter.

<a id="a-pan-paints-nothing"></a>**A pan paints nothing.** A frame of a drag of the canvas only moves layers, whatever the canvas holds: React Flow's `<Background>` moves its pattern inside an svg as large as the canvas, and its viewport is no layer of its own, so every frame of a pan painted and rasterized the whole canvas again (an overview holding an embedded card lagged behind the pointer on a large screen of high density). The canvases (`CardDiagram`, `SwitchCanvas`, `AnimationCanvas`) draw their dots with `CanvasDots.jsx` instead: the same dots in the same places, a pattern depending on the zoom alone, in a layer one gap larger than the canvas on each side, moved by less than a gap on whole device pixels; and while the pane is dragged (`.react-flow__pane.dragging`) the viewport is a layer of its own (`will-change: transform`), only then, since a layer kept through a zoom would show its words at the scale it was drawn at. Measured on the overview of the migration doc page: 20 frames of a drag rasterized ~84 ms before, nothing after.

<a id="the-edit-card-follows-without-drawing"></a>**The edit card follows without drawing.** The edit card follows its principal at every frame (a pan, a label dragged along its line), and where it stands is written on its element (`left`, `top`, `maxHeight`, `visibility`), never through React state: a place kept as state drew the card and all it holds again at every frame, and the host's `PropEditor` measured its column of names each time (a layout of the whole page per name), so a pan or a label dragged with the card of a line open ran at ~50 ms a frame. The card is drawn again only when what it shows changes. The `KeyValues` of react-comp-misc under the `PropEditor` measures its column of names only when the names change, all of them in one layout.

React Flow supplies canvas interaction and path utilities. The diagram supplies the domain-neutral schema, automatic layout policy, validation, and serialization. Table rows and choice options belong to node renderers, not to the graph adapter. Reusable card content can therefore appear both inside a node and in a standalone card without forcing a static card to support canvas interaction.

## A block mounted again

A block is mounted again when the document enters or leaves edit mode (the page renders another body, and every block in it is a new mount) and when the reader comes back to it. Whatever the block keeps in the [block's component state](../../../main/doc_page_impl_mdx_comp_state.md#stores-kept-across-mounts) is there at once, but React Flow still draws the cards of a new canvas a frame after it mounts and the lines a frame or two after that (they need the measured cards and anchors), and a canvas played by remotion's `Player` (the [animation](card-diagram-animation.md), the switch under it) waits until the player measured itself. Each of those frames would show the block empty or without its lines.

`CanvasStill.jsx` covers them. A host of a canvas (`DiagramERView`, `SwitchCanvas`, `AnimationCanvas`, and the player area of `SwitchAnimation`) takes a copy of its html as its mount leaves, kept for the block (`useCanvasStill(config, name, hostRef)`, under `${name}-still`), and the next mount shows that picture over itself, opaque and without taking the pointer, until its live canvas has as many cards and lines as the picture (or has had a few frames to settle: what it draws may have changed). The picture is read in a layout effect, not while rendering: the last mount leaves in the same commit, after the new one rendered. A canvas whose config has no `stateKey` keeps nothing and draws as before; a component building the config of an inner diagram derives one from its own (`${stateKey}|item:${key}`).

## Search

A reader finds words in a diagram as in a code editor: with the pointer over the canvas, the key of `find/open` (`mod+f` in the default map, [Finding in a part of the page](../../../main/doc_page_impl_api.md#finding-in-a-part-of-the-page)) opens a bar at the top right of the viewport, as does the **search button** where a reader sees it (the magnifier in the path bar of the switch layer, `SwitchPathBar`; beside the zoom controls of a diagram of one scene, `DiagramSearchControl`), pressed while the bar is open; Enter and Shift+Enter (or its arrows) go to the next and the previous thing found, Escape closes it. It searches the **data** of the diagram, not what happens to be drawn, so it finds rows behind a row break and, in the switch layer, scenes too deep to be drawn; what it finds is then **marked where it is drawn**.

```text
the bar (DiagramSearchStore)  text, match case, whole word, depth  ──► request { text, isCaseSensitive, isWholeWord, depth, depthMax }
diagramSceneSearch(graph)      every node, every line, in reading order ──► result { path, nodeList, connectionList }
  a node                       contract.searchMatch(node, helper)     ──► { partList, childList, isWhole? } | null
                               else its schema: title fields, head fields, every field of every row
                               else the words of its data (not how it looks: tone, icon, sizes, links)
  a line                       its label
diagramSearchItemListBuild     one item per part found, a scene inside a card right after the card ──► what Enter steps through
diagramSearchStateBuild        'match' | 'current' per node, part, line, and per card holding the current one
```

**The contract** (`DiagramSearch.js`). A kind may answer itself, `contract.searchMatch(node, helper)`, with the **parts** that matched (ids of its own: `title`, `row/{id}`, `item/{id}`, `tab/{id}`), the scenes inside it that matched (`childList`), or `isWhole` for a match with nothing finer to point at. `helper` gives `test(text)` (the request's literal, case and whole word, whole words in any script), `textListOf(value)`, `cardSchemaSearch(node)` and `childSearch(scene, view)`. A kind that does not answer is searched by its **schema** when it is a card, read as the editor reads it (`cardSchemaGet`: a generic table's fields are those of its data), a cell by its value (an enum by its label) or, where a variant draws a cell otherwise, by `contract.searchCellTextGet(field, row, data)` (the Dataverse cards: the id of a column without a logical name); else by the words of its data. A registered component as a node is searched by the words of its data.

**Cells are not asked.** A cell has no component of its own: what a variant changes is how the card draws a value (`cellRender`), so the kind, which knows its variant, says what text a cell holds; a custom card says so for all of it through `searchMatch`. The words are then found in what is drawn without asking anyone (below), so nothing in a card has to take part for its words to be highlighted.

**Depth.** `request.depth` is how deep the scene being searched is embedded (0 the scene searched first), `depthMax` the deepest a search goes. A kind holding a scene asks for it through `helper.childSearch`, the one place a search goes deeper: past `depthMax`, or into a scene already in the chain, it answers nothing, so the search stops there whatever the kind does. A diagram of one scene has no scenes inside and offers no depth; the switch layer does ([below the cards](card-diagram-flexible-switch.md#search-in-scenes)).

**Marks.** The search of a canvas is in `DiagramRenderContext.search`; `useDiagramSearchMark(nodeId)` reads how a node, a part of it or a line is marked, in the scene a card is drawn in (`DiagramSearchPathContext`). The node's wrapper (`.doc-vis-node`, `.doc-switch-static-node`) carries `data-search="match|current"`, outlined; the table card marks its title and its rows (tinted); a stack item and the html label of a line, theirs. The words themselves are highlighted by the **CSS Custom Highlight API** (`DiagramSearchHighlight.js`): ranges of the text inside what is marked, painted by `::highlight(doc-diagram-search)` and `::highlight(doc-diagram-search-current)`, recomputed as the canvas draws (a mutation observer), never a change of the elements of a card.

**The current item** is brought into view (`useDiagramSearchHost`): the host's camera moves so its innermost mark stands in the middle, zooming in only as far as reading it takes, and not at all when it is in view and readable. In view is inside the host by a margin and not under the bar: the bar covers its own box at the top right, not the whole top, where the title of a scene focused stands beside it (`diagramSearchCameraReveal`). A host prepares it first where it needs to: the switch layer scrolls a stack to the item holding it.

**A host** (a canvas) gives a searcher of what it shows and its camera: `DiagramERView` its graph, `SwitchCanvas` the scene shown with the scenes inside it. The hook registers the canvas as a find scope of the page, keeps the result fresh (a reaction, since a search may read scenes not read yet), the highlights and the reveal; `DiagramSearchBar` is the bar. The search of a block of scenes is kept with its store (`SwitchStore.searchStoreGet`, made by the canvas or the button of the path bar, whichever asks first), so it survives the document entering edit mode.

## Existing ER Data

The legacy grammar is identified by `tables` and `relationships` without the new `version`. It is the ER grammar of Dataverse tables: its tables become Dataverse kinds, so it reads only in a component whose registry has them (`DiagramER`). New data declares `version: 1` and `nodes`/`connections`; mixed grammars or unknown versions fail explicitly. A compatibility adapter converts legacy content in memory:

| Legacy data | Generic model |
| --- | --- |
| Ordinary table | Node with `renderer: { type: dataverse-table }`; content under `data`. |
| Table with `kind: choice` | Node with `renderer: { type: dataverse-choice }`; preserve its existing labels, pseudo-columns, and purple visual convention. |
| `table.position` | Node-owned position; absent coordinates use the legacy two-column fallback to preserve the initial view. |
| Relationship endpoint | An explicit handle anchored to `column/<columnId>`, then an endpoint naming that handle. |
| Relationship label and appearance | Connection label and explicit legacy `smoothstep` defaults. |

The choice renderer's compatibility input accepts the existing pseudo-column structure; new choice-specific content can expose different anchors through the same contract. Migration does not invent or fetch database option values.

Materialize the legacy left/right heuristic once during conversion, then use stable handle IDs that do not encode the side. Preserve shared handles for identical node/column/role/side endpoints. Retain the resolved legacy positions so moving one node later does not trigger a new migration layout. The component marker and title remain outside graph data. Move a legacy block's `height` into `viewport.size.height`; legacy blocks may still supply that property as a fallback.

Reading a document never rewrites it. Keep the existing component tag as a compatible entry point; a more general visualization tag may use the same engine without imposing an ER-specific schema.

## Standalone Cards

A standalone card (`CardStandalone.jsx`, `cardStandaloneCompCreate`) renders one node of its registry without React Flow, handles, dragging, panning, or zooming, with `{ version: 1, node }`. The node must be of a kind of the registry that is a card (one with a schema). Data without `version` is the older form of a series, converted by the registry's `cardLegacyConvert` when it has one, and refused otherwise. The card is the same component, with the same normalization, markup, styles and stable row ids, as inside a diagram; the outer wrapper only constrains size and scrolling. `DiagramDataverseEntity` is the standalone card of the Power Platform series ([Power Platform](power-platform.md#the-standalone-dataverse-card)).

## A diagram without a canvas

`DiagramStatic` (`DiagramStatic.jsx`) draws a whole diagram with no React Flow: the same cards, placed absolutely, their lines in one svg. Nothing pans or zooms; the block is as large as what it draws (the cards as measured, and the lines), and scrolls with whatever holds it. It is for a place where a canvas would be in the way: a side panel, a page that is itself a diagram, a list.

```text
<DiagramStatic diagram registry resolve? padding? frame? onNodeClick? onSize? />

diagram       the data of a diagram; a node without a position stands on the default grid, a
              background written `around` other nodes follows them as they are measured
onNodeClick   (node, event): a click on a card that is not a background. A card with `link` shows a
              pointer, and what a link opens is the caller's to say: there are no scenes to switch to
onSize        ({ width, height, xOrigin, yOrigin }): the size of the block, and where the point (0, 0)
              of the diagram is drawn in it. The block starts at what is drawn farthest up and left,
              so something a caller lays over the diagram (a button of its own) is placed from the
              origin: from the corner of the block it moves whenever that farthest thing does
frame         { x, y }: the top left corner of the block, fixed (less the padding). A caller whose
              cards change size in place gives it, so the diagram does not move when they do
```

**A drawing that must stay where it is gives its frame.** The block of a still diagram starts at what is drawn farthest up and left, so a card drawn larger than before (the mark of the one shown, in a tree) moves the whole drawing, every line and every card, by as much as that card grew. Nothing of what is drawn changed place, yet everything is seen to move. A caller knowing how far its cards may reach says so with `frame`, from its layout (a tree: the farthest a mark of the one shown reaches, whichever is shown), never from what is drawn now; the origin then depends on the layout alone.

Its pieces are what the switch layer draws [a scene inside a card](card-diagram-flexible-switch.md#one-canvas-no-canvas-inside-a-canvas) with (`DiagramStaticNode`, `DiagramStaticLine`, `DiagramStaticLabel`): one way of measuring anchors and of drawing a line between two measured ends, whether or not there is a path system around it. A static diagram is read-only by construction; it has no editor, no search and no camera.

## Design Checks

- A diagram creates and reads only the kinds of its registry; a node of another series is an error naming the known types.

- A source table, custom registry operator, and target table connect through the same handle model.
- Moving a row handle between left and right preserves every attached connection and its ID.
- Reordering rows or changing their height keeps handles attached to the intended row.
- Automatic nodes avoid explicit nodes; reopening preserves saved numeric coordinates and dimensions.
- A saved camera is restored without a fit operation replacing it.
- Connection defaults and per-line overrides survive save/reload, including custom rendering and manual routes.
- Save, Cancel, undo/redo, and failed writes keep graph content and geometry consistent: an undo puts the draft back exactly (rows, handles, connections, positions, the comments of the initial text), the canvas shows the restored positions, the path points at nothing that is gone, and nothing of the history is in what is saved.
- A new session starts with an empty history; a save ends the session and its history; a selection never becomes a step.
- Legacy FB and property diagrams retain their tables, choice cards, connections, and initial positions through conversion.
