# cloud-dev-vis

A package of document components for drawing cloud architecture and the design of cloud resources. A workspace or a doc page imports it by its folder or its name (`packageList`); every doc page of that workspace can then write its components. What a package is, and the rules its folder follows, is in [Packages](../../../main/doc_page_impl_package.md).

Its main system draws **node cards** joined by **connection lines** on a React Flow canvas: one YAML data format, one look of cards and lines, one visual editor. The components are grouped in **series**, one folder each under `comp-mdx/`:

```text
cloud-dev-vis/
├── doc-package.yaml        name, description, packageDependList
├── package.json            marks the .js files as ES modules for node (tests); not an npm package
├── doc/
│   ├── README.md               this document
│   ├── card-diagram-usage.md   drawing with the framework: what to choose, the conventions, the checks
│   ├── card-diagram-usage-animation.md  for authors: a diagram moving between states (CardDiagramAnimation)
│   ├── card-diagram-usage-flexible-switch.md  for authors: scenes by path (CardDiagramSwitch, DiagramERSwitch)
│   ├── card-diagram-usage-parametric-canvas.md  for authors: drawing on a diagram, groups placed by rules
│   ├── card-diagram.md         changing the framework: the standards, the checklists (read before changing anything)
│   ├── card-diagram-dev.md     fixing or building what an application shows on a canvas: which layer it belongs to
│   ├── card-diagram-connection-line.md  shaping a line by anchors and handles: design, implementation, usage
│   ├── card-diagram-arrange.md          arrangers, which lay out a diagram by rules: for a generator, a first layout, or by hand
│   ├── card-diagram-impl.md    the base series, design and implementation: data format, canvas, cards,
│   │                           editor, history, node registries
│   ├── power-platform.md       the Power Platform series, design
│   ├── aws.md                  the AWS series, design
│   ├── card-diagram-animation.md  the animation of a card diagram, design
│   ├── card-diagram-flexible-switch.md  many scenes in one viewport, design
│   ├── card-diagram-parametric-canvas.md  drawing on a diagram, and groups placed by parameters, design
│   └── power-platform-migration.md  a database migration as data: its items, scenes and editors
├── .doc-page/              makes the package a doc page: entry, source rules, side panel, assets of its
│                           demonstrations, the template of its playground
├── script-icon/            aws-icon-fetch.mjs: fetches the official AWS icons (aws.md#the-official-icons)
└── comp-mdx/
    ├── card-diagram/       the base series       CardDiagram
    ├── card-diagram-animation/  animation        CardDiagramAnimation
    ├── card-diagram-switch/  scenes by path       CardDiagramSwitch
    ├── card-diagram-parametric-canvas/  the parametric canvas: a feature of the diagrams, no component of its own
    ├── aws/                AWS                   DiagramAws, DiagramAwsSwitch, DiagramAwsArchitecture,
    │                                             DiagramAwsResource; icon-official/: the official icons,
    │                                             fetched, ignored by git
    │                       comp-aws.md            for authors: which card for which resource
    ├── demo/               what its documents demonstrate with: MigrationStep
    └── power-platform/     Power Platform        DiagramER, DiagramPowerAutomate, DiagramBusinessRule,
                                                  DiagramDataverseEntity, DiagramERSwitch;
                                                  migration/: the modes of a migration as a frontend object
                            comp-diagram-er.md     for authors: DiagramER, CardDiagram, DiagramDataverseEntity
                            comp-powerplatform.md  for authors: DiagramPowerAutomate, DiagramBusinessRule
```

The documents written for authors are the usage documents of the components, with live examples, each in the folder of its component, beside its code (a component folder's Markdown documents are collected as documents, its other files never are: [Components of a package](../../../main/doc_page_impl_package.md#components-of-a-package)); the design documents are in `doc/`. The package is a doc page as well ([A package as a doc page](../../../main/doc_page_impl_package.md#a-package-as-a-doc-page)): `react-doc dev package/cloud-dev-vis` shows them alone, and the workspace of the project lists it beside its demonstration. Served alone it is edited like any doc page; in the workspace it is read-only, also its assets, except its playground.

## Core concepts

- **Node and connection.** A diagram is nodes (what is drawn, where) and connections between named handles on them. The YAML is the source of truth; React Flow objects are derived from it and never saved ([Core Model](card-diagram-impl.md#core-model)).
- **Draft and history.** While a block is edited, a draft of the same YAML is the truth, changed only through the store's one method, which validates every change and records it, so every command can be undone and redone within the session; the selection is not recorded, and nothing of the history is saved ([History](card-diagram-impl.md#history)).
- **Node kind.** Everything the engine knows about one node type (`renderer: { type: ... }`): how to check its data, which anchors it offers, the rows and fields the editor works with, the card that draws it, and how the create panel makes a new one.
- **Node registry.** The list of kinds one diagram component can draw and create. It is fixed per component type, in code.
- **Series.** A folder of components sharing one registry. The **base series** (`card-diagram`) holds the engine and the generic kinds; every other series (Power Platform, AWS) is a list of kinds plus the components bound to them.
- **Mark.** A node drawn as a shape with its name under it, for an overview: a kind of its own a series builds, never a look of another kind; a thing seen as a card and as a mark is two views of one scene under one id ([Marks](card-diagram-impl.md#marks)).
- **Arranger.** A set of rules laying out a diagram, applied by a generator every time it builds a scene, or by an author whenever asked ([Arrangers](card-diagram-arrange.md)).
- **Feature.** A layer over the diagrams of a registry, which the engine reaches only through hooks: it owns a section of the data, may place nodes, may bring kinds and apis, and may join the editor ([Features](card-diagram-impl.md#features)). The parametric canvas is one: groups whose members are placed by rules (constraints between reference points, layouts, locators whose lines things stand on), shapes and text, with a tool bar and a panel of the structure ([card-diagram-parametric-canvas.md](card-diagram-parametric-canvas.md)); the base, Power Platform and AWS series list it.

```text
base series (card-diagram)                         a platform series (power-platform, aws ...)
  engine: canvas, stores, editor, create panel  <-   its kinds: contract, schema, card, create entry
  generic cards: table, resource card, operator <-   uses them for its own cards
  node registry mechanism                       <-   builds its registry, binds it to its components
  CardDiagram = engine + { table, operator }         DiagramER = engine + { table, operator, dataverse-..., ... }
```

## The design pattern

1. **The engine knows no platform.** Nothing in `card-diagram/` imports a platform series. Everything specific to a node type comes from the registry the component is given; adding a series adds a folder and changes nothing in the base.
2. **One registry per component type.** Each series builds its own registry and binds it to its components (`cardDiagramCompCreate`, `cardStandaloneCompCreate`). A diagram only offers, and only reads, the kinds of its registry, so a Power Platform diagram never offers the cards of another platform, and a node of the wrong series is an error that names the types the diagram knows. Combining registries by configuration is left for later; a combination today is a registry written in code (the Power Platform registry includes the generic kinds of the base series this way).
3. **New cards are schemas over the generic cards.** The table card has any number of fields and rows; the resource card has head fields and property rows. A platform card is a schema on one of them plus, at most, a small variant (an icon, an accent color, a badge).
4. **Registered components stay open to every diagram.** A node drawn by a component of the page (`renderer: { component }`) is not a kind of any registry; it is resolved through the component registry of the page, in every diagram.
5. **One place for every change of the draft.** A command of the editor, of the base or of a series, changes the draft through `DiagramEditStore.changeApply` and nowhere else: validation, the message of a refusal, the path's redirects and the history of undo / redo all hang on that one place, so a series gets them without writing them.

More in [Node Registries](card-diagram-impl.md#node-registries) and [History](card-diagram-impl.md#history).

## Where to read next

| To ... | Read |
| --- | --- |
| **draw diagrams** (by hand or from a generator) | [card-diagram-usage.md](card-diagram-usage.md), which points to the rest |
| try something out | the **Playground** of the side panel: a document git ignores ([Playground documents](../../../main/doc_page_impl_test.md#playground-documents)) |
| shape a connection line, or keep lines off each other | [card-diagram-connection-line.md](card-diagram-connection-line.md) |
| lay out a diagram by rules, or write an arranger | [card-diagram-arrange.md](card-diagram-arrange.md) |
| change anything of the framework, add a kind, a series or a command | the guidance [card-diagram.md](card-diagram.md) first: the standards and the checklist of that kind of change |
| fix or build something an application shows on a canvas (a card of its board, a component a card holds, a bar over a card) | [card-diagram-dev.md](card-diagram-dev.md): fix it in the lowest layer that has it (the component, the framework, the application), found by reproducing it in another host |
| understand the data format, the canvas, the editor, the history, or add a generic card | [card-diagram-impl.md](card-diagram-impl.md) |
| change a Power Platform card or component | [power-platform.md](power-platform.md) |
| draw a system on AWS, or change an AWS card | for authors [AWS diagrams](../comp-mdx/aws/comp-aws.md); the design [aws.md](aws.md) |
| draw one thing at two levels of detail, and keep its lines attached | [Cards and marks](card-diagram-usage.md#cards-and-marks), [When a node changes its look](card-diagram-usage.md#when-a-node-changes-its-look-its-lines-stay-attached) |
| write diagrams in a document | [Data diagrams](../comp-mdx/power-platform/comp-diagram-er.md), [Power Platform diagrams](../comp-mdx/power-platform/comp-powerplatform.md) |
| make a diagram move between named states | for authors [Card Diagram Animation](card-diagram-usage-animation.md); the design [card-diagram-animation.md](card-diagram-animation.md) |
| show many diagrams in one viewport, by path, with smooth switching | for authors [Card Diagram Scenes](card-diagram-usage-flexible-switch.md); the design [card-diagram-flexible-switch.md](card-diagram-flexible-switch.md) |
| draw on a diagram with tools (shapes, text, patterns), or place a group of nodes by parameters | for authors [Drawing on a Card Diagram](card-diagram-usage-parametric-canvas.md); the design [card-diagram-parametric-canvas.md](card-diagram-parametric-canvas.md) |
| keep a database migration as data and draw it | [power-platform-migration.md](power-platform-migration.md) |
| add a series for another platform | [Adding a series](card-diagram.md#adding-a-series), then [Node Registries](card-diagram-impl.md#node-registries): a folder with its kinds, its registry, its components and a `comp.yaml` |

## Implementation

| Place | Role |
| --- | --- |
| `comp-mdx/card-diagram/node-registry.js` | `nodeRegistryBuild`, `nodeRegistrySearch`: the registry mechanism, with the features of a registry |
| `comp-mdx/card-diagram/card-diagram-node-registry.js`, `CompactCard.jsx`, `CardIcon.jsx`, `CardIconData.js`, `CardIndex.jsx`, `CardLegend.jsx`, `CardSheet.jsx`, `CardSheetSwitch.jsx`, `CardSheetCallout.jsx`, `CardImage.jsx` | the generic kinds (`table`, `operator`, `card-note`, `card-brief`, `card-database`, `card-icon`, `card-caption`, `card-matrix`, `card-sheet`, `card-sheet-switch`, `card-sheet-callout`, `card-image`, `card-index`, `card-legend`, `card-comp`, `scene-box`) and the registry of `CardDiagram` |
| `comp-mdx/card-diagram/CardSheet.jsx`, `CardSheetData.js`, `CardSheet.css` | the sheet card: a sheet of a spreadsheet as it is shown, its cells, tabs and notes ([the sheet card](card-diagram-impl.md#the-sheet-card)) |
| `comp-mdx/card-diagram-animation/` | the animation: [card-diagram-animation.md](card-diagram-animation.md#implementation) |
| `comp-mdx/card-diagram-switch/` | scenes by path: [card-diagram-flexible-switch.md](card-diagram-flexible-switch.md#implementation) |
| `comp-mdx/card-diagram-parametric-canvas/` | the parametric canvas: [card-diagram-parametric-canvas.md](card-diagram-parametric-canvas.md#implementation) |
| `comp-mdx/power-platform/migration/` | a migration as data: [power-platform-migration.md](power-platform-migration.md#implementation) |
| `comp-mdx/demo/migration-step/` | a registered node renderer the documents demonstrate |
| `comp-mdx/card-diagram/CardDiagram.jsx`, `CardStandalone.jsx` | the canvas and the standalone card, and their factories `cardDiagramCompCreate`, `cardStandaloneCompCreate` |
| `comp-mdx/card-diagram/DiagramERData.js`, `DiagramERStore.js`, `DiagramEdit*.js`, `DiagramRender.jsx` | normalization, the canvas model, the editor's draft and path, the node and edge components (their names keep the `DiagramER` prefix of the series they started in) |
| `comp-mdx/card-diagram/DiagramRoute.js`, `DiagramRouteControls.jsx`, `DiagramApiList.js`, `DiagramCanvasRegistry.js` | the route of a line, its controls, and the apis of a diagram: [card-diagram-connection-line.md](card-diagram-connection-line.md#implementation) |
| `comp-mdx/card-diagram/DiagramArrange.js`, `DiagramArrangeOutline.js`, `DiagramArrangeRows.js`, `DiagramArrangeLayers.js`, `DiagramArrangeRouter.js`, `comp-mdx/power-platform/er-arrange/` | the contract of an arranger, the arrangers of the base series, the lane router they share, and the arrangers of ER diagrams: [card-diagram-arrange.md](card-diagram-arrange.md) |
| `comp-mdx/card-diagram/CardComp.jsx`, `CardCompData.js`, `CardCompEntry.js`, `CardCompAsset.js`, `CardCompHold.js` | the kind `card-comp`: a component of the page in a card, its data (a block of a document taken as a card: a code block, an MDX block), the components it may hold, its view, its editing, data held in an asset item ([A component in a card](card-diagram-impl.md#a-component-in-a-card)); a card whose component holds others taking a card dropped on it and letting one go (`CardCompHold.js`) |
| `comp-mdx/card-diagram/DiagramConnectCreate.js` | a line let go on the empty canvas: what can take it (the kinds whose new node has a handle for it), which handle, where the node goes so that handle stands where the line was let go ([A line let go where nothing takes it](card-diagram-impl.md#a-line-let-go-where-nothing-takes-it)) |
| `comp-mdx/card-diagram/DiagramNodeTake.js` | a node holding others: the holder under the pointer asked through the contract of its kind, its mark, the data of a take ([A node holding others](card-diagram-impl.md#a-node-holding-others)) |
| `comp-mdx/card-diagram/CardMark.jsx`, `CardMarkData.js` | a mark: the kind a series builds (`cardMarkKindBuild`), its shape, its anchors, where a handle stands on its outline: [Marks](card-diagram-impl.md#marks) |
| `comp-mdx/aws/` | the AWS series: [aws.md](aws.md#implementation) |
| `comp-mdx/card-diagram/CardIconToken.jsx`, `CardIconTokenData.js` | an icon in a text of a card: a token kind of the cell editing kit, and its text for generators ([Icons in a text](card-diagram-impl.md#icons-in-a-text)) |
| `comp-mdx/card-diagram/DiagramPopupPlace.js` | where a popup opened at a point stands: a corner of it on the point |
| `comp-mdx/card-diagram/DiagramResizeHandles.jsx`, `DiagramNodeResize.js` | the resize handles of the node selected, on the frame of the selection, and the one rule of what they change, read from the node: corners keeping the ratio (Shift: free), edges one dimension ([Card Editing](card-diagram-impl.md#card-editing)) |
| `comp-mdx/card-diagram/DiagramRemove.js`, `DiagramRemoveConfirm.jsx` | what Delete takes away of what is selected and what depends on it; the question asked first ([Removing what is selected](card-diagram-impl.md#removing-what-is-selected)) |
| `comp-mdx/card-diagram/GroupCard.jsx` | the kind `group`: things held together by membership, each where it is; drawn only while selected (its frame, its name typed on its chip); a box around what it holds or of its own ([Groups](card-diagram-impl.md#groups)) |
| `comp-mdx/card-diagram/DiagramSelect.js`, `DiagramBoxSelect.jsx` | what may be selected while editing, how many at once and by which gesture (the `select` of a diagram, a host's over it); many things selected; the box dragged from the empty canvas, inside it or touching it; lining up and spreading ([Selecting](card-diagram-impl.md#selecting)) |
| `comp-mdx/card-diagram/DiagramWordsSelection.js` | words selected in a card are let go on a press on the canvas beside them, which the pan takes from the browser ([Changing the canvas](card-diagram.md#changing-the-canvas-or-the-cards)) |
| `comp-mdx/card-diagram/DiagramDepth.js` | the depth of the nodes and the lines: the drawing order, the z-index every renderer draws with, the depths a move to the front, to the back or one step writes ([Depth](card-diagram-impl.md#depth)) |
| `comp-mdx/card-diagram/DiagramNodeStyle.js`, `DiagramColorValue.jsx` | the style of a node (its fill, its edge): read, the variables its card draws with, the palette; the color control of the edit card ([The style of a node](card-diagram-impl.md#the-style-of-a-node)) |
| `comp-mdx/card-diagram/DiagramStatic.jsx` | a diagram drawn without a canvas, and the pieces the switch layer draws an embedded scene with: [A diagram without a canvas](card-diagram-impl.md#a-diagram-without-a-canvas) |
| `comp-mdx/card-diagram/DiagramPanel.jsx`, `DiagramPanelStore.js`, `DiagramPanelGraph.jsx`, `DiagramPanel.css` | the panel of the visual editor: its tabs, brought by the features and the hosts (Structure, Scenes), one properties column, the small canvas of a graph of relations ([The panel](card-diagram-impl.md#the-panel)) |
| `comp-mdx/card-diagram/DiagramPanelTree.jsx`, `DiagramPanelTreeData.js`, `DiagramPanelTreeStore.js` | the paged tree of the panel: pages of direct children, filters of a level, the search, a reveal, rows in view only ([The paged tree](card-diagram-impl.md#the-paged-tree)) |
| `comp-mdx/card-diagram/DiagramEditHistory.js` | `EditHistory`: the history of a draft (steps, typing groups, undo, redo), generic over the state its owner records; `DiagramEditStore` records in it from `changeApply` and `DiagramVisualEdit` offers it in the bar and on the keys |
| `comp-mdx/card-diagram/TableCard*.js(x)`, `ResourceNodeCard.jsx`, `OperatorCard.jsx` | the generic cards and their schemas |
| `comp-mdx/card-diagram/card-diagram-comp.js` | the exposure shared by every diagram component, and the definition of `CardDiagram` |
| `comp-mdx/power-platform/power-platform-node-registry.js` | the Power Platform kinds and its two registries |
| `comp-mdx/power-platform/power-platform-comp.js` | the four components of the series |
| `comp-mdx/*/comp.yaml` | the manifests: tag names, modules, and the build-time dependency extractor (`dependencyCollect`) |
