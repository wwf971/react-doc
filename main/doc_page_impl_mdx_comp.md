<!-- Design of components available inside documents. Parent document: doc_page_impl.md -->

# MDX Components: Design

Components that authors can use inside md/mdx documents live under `built-in/comp-mdx/`, one folder per component family. They are ordinary registered components: `config.yaml` `compRegistry` maps a tag name to a component id, and the component definition in `compById` (created with `compDefine()`) provides the render component, how the registry boundary treats it, and what it exposes about itself ([What a component exposes](#what-a-component-exposes)). Registration, placements, and the common `{ data, config, onEvent }` interface are described in [Document Page: Design](doc_page_impl.md#component-registry). A doc page may bring components of its own, found in its component folders (`.doc-page/comp-mdx/` by convention, never beside its documents: [the doc page folder](doc_page_impl_dir.md#layout)) and mounted by the plugin ([Components of a doc page](#components-of-a-doc-page)).

```text
document  <!--renderComp=FileTree,id=x-->  or  <FileTree .../>
   -> compRegistry: tag name FileTree -> id common/FileTree
   -> compById: definition { CompRender, componentType, dataRefTypeList, placementList, dataBuild, expose }
   -> RegisteredComp: normalize input into { data, config, onEvent }
   -> render component
```

## What a component exposes

Everything a component says about itself is in its registry definition, made by `compDefine(Xxx, options)`; nothing about a component is known anywhere else. In summary:

```text
a component definition (compDefine)
├── CompRender                       the React component, given { data, config, onEvent }
├── how the registry boundary treats it (RegisteredComp)
│   ├── placementList                where it may render: mdx, commentBlock, commentInline, edit, objectView,
│   │                                visualizationNode, tableCell, serviceSettings, ... (undefined: anywhere)
│   ├── componentType, dataRefTypeList   what it can be referenced as, whose data it reuses (dataRef)
│   ├── dataBuild                    how its input becomes { data, config }
│   ├── isAssetAware                 told whether its data is inline or an asset (config.assetInfo)
│   ├── assetDependencyListGet       the files and assets its data refers to
│   └── deleteFileListGet            the files it offers to delete with its block
└── expose: what it tells the page about itself
    ├── standard names: normalized at registration, read through accessors
    │   ├── meta                     facts: label, description, isReadOnly, isEditSourceAccepted, isInsertCommon,
    │   │                            isEditEnterButtonOnly, isAssetOnly, isEditAssetAccepted, isNotInDoc,
    │   │                            isEditSlashEnabled, slashName, slashAliasList, isFlowCanvas, assetSaveMode,
    │   │                            insertObjectPick, configDefineList, configPackage, family, familyLeaf
    │   │                            (#a-family-of-components), isListed, tagNow, any key of its own
    │   ├── icon                     a component drawing its icon at any size
    │   ├── viewModeList             the ways its data is displayed, one default (config.viewMode)
    │   ├── editModeList             the ways its data is edited in place (+ the built-in source mode)
    │   ├── sourceDefaultCreate      the source of a new block, for the insert menu
    │   ├── blockTextRead            its block of a form of its own read as its data (Code, MathBlock)
    │   ├── apiList                  the apis it offers the unified api registry, {compId}/{name}
    │   ├── objectView               the object types it draws, in which contexts (icon, inline, card, block)
    │   ├── objectInner              the frontend object types whose inner paths it answers for: what a path
    │   │                            names inside an object, the candidates completing a typed one
    │   ├── pagination               its data laid out on pages: the flow, the pieces, where they are cut
    │   ├── portal                   it can draw a portal, a whole-window app of a frontend object: what it
    │   │                            is made for, where the standard switcher stands
    │   ├── blockLabelGet            what a block of it is called in edit mode, from what the block names
    │   │                            (ObjectFrontend: the type of its object); else its tag name
    │   ├── hold                     it holds blocks of other components in its data: what it holds, takes
    │   │                            and lets go (a weekly timetable holding meetings: #a-component-holding-others)
    │   └── fileTake                 it holds files given to it (an image, a grid of files): the types, one or
    │                                many, the data of a new block holding them (#files-a-component-is-given)
    └── non-standard names: kept as declared, read by whoever knows them (compExposeGet)
        ├── visualizationNode        e.g. the node contract of a card diagram: anchorListGet, sizeDefault
        ├── dataFields               its data value by value, for whoever edits it without drawing it, as a
        │                            second way only (doc_page_impl_edit.md#editability-everything-a-reader-sees-is-edited-where-it-stands):
        │                            { fieldList: [{ id, label, placeholder?, isMultiline?, kind?: enum, valueList?,
        │                            valueLabels? }], valueListGet(data), rawWithValue(data, id, text) } (the edit card
        │                            of a card holding it; a field of kind enum is a property chosen, a time format);
        │                            entries?: its data as entries in an order of its own (a card of oa: package/oa/
        │                            doc/README.md#a-card-is-its-entries): { label, listGet(data) -> [{ key, label, value,
        │                            isStandard, placeholder }], rawWithValue(data, key, text), rawWithMove(data, from, to),
        │                            rawWithRemove(data, key), rawWithAdd(data), rawWithRename(data, key, keyNew),
        │                            keyReason(data, key, keyNew) }, each rawWith… the text changed or null (nothing)
        ├── timeItem                 of the oa package: it is at a time, { spanGet, spanSet, titleGet }, for whoever
        │                            collects times (package/oa/doc/time.md#a-card-at-a-time: a weekly timetable)
        ├── blockViewList            the views a block of it is drawn in, written as view= on its marker (not view
        │                            modes: those are the reader's): [{ id, label, description, isTile? }], the
        │                            first the default; isTile: the view draws a tile (Code, Mdx: icon). Read by
        │                            what holds such a block and offers the choice (a card of a card diagram)
        └── nodeSizeDefault          { width }: the width a card of a card diagram holding it starts at
                                     (ExcelUniver: 480; the rest start 240 wide)
```

A definition says two kinds of things about a component. The first is how the registry boundary (`RegisteredComp`) treats it: where it may render (`placementList`), what it can be referenced as (`componentType`, `dataRefTypeList`), how its input is normalized (`dataBuild`), what it is told about its data (`isAssetAware`, `assetDependencyListGet`; [Components and the asset service layer](#components-and-the-asset-service-layer)), and which of the files its data names it offers for deletion with a block of it (`deleteFileListGet(data) -> [{ path, reason? }]`, an opt-in capability the edit layer asks for without knowing the component: [Deleting blocks](doc_page_impl_block_ops.md#deleting-blocks); `Image` and `ImageGrid` offer their image files). The second is what the component tells the page about itself, for the page to offer to readers and authors: that it is read-only, in which ways it can be displayed and edited, what its icon is, how a new block of it starts, which config keys it has. These are the component's **exposure**, the `expose` option of `compDefine()`:

```text
compDefine(Xxx, {
  placementList, componentType, dataRefTypeList, dataBuild,     how the registry boundary treats it
  isAssetAware, assetDependencyListGet, deleteFileListGet,
  expose: {                                                     what it tells the page about itself
    meta:          { label, description, isReadOnly, isEditSourceAccepted, isInsertCommon,
                     isEditEnterButtonOnly, isAssetOnly, isEditAssetAccepted, isNotInDoc, isEditSlashEnabled,
                     slashName, slashAliasList, isFlowCanvas, assetSaveMode, assetManage, configDefineList, ... }
    icon:          a component drawing the icon of Xxx at any size
    viewModeList:  [{ id, label, description, icon, isDefault, isDefaultInPlaceList }]   the ways its data is displayed
    editModeList:  [{ id, label, description, icon, isDefault }]   the ways its data is edited in place
    sourceDefaultCreate: (env) => { lang, raw, props } | { text } | undefined
                                                                 the source of a new block
    blockTextRead: (text) => { lang, raw, props } | null           its block of a form of its own (a fence,
                                                                 $$ lines) read as the data of a block of it
    apiList:       [apiDefine({ name, label, paramList, run, ... })]    the apis it offers the unified api registry
    objectView:    { typeList, contextList, priority }               the objects it draws, for the object registry
    pagination:    { pieceListGet, pieceTypeById, pageClassName?, pageSpec? }   its data on pages (doc_page_impl_pagination.md)
    portal:        true | { deviceList?, switcherPlace? }             it can draw a portal (doc_page_impl_portal.md)
    hold:          { heldListGet, takeCheck, take, letGo? }          it holds blocks of other components
    fileTake:      { typeList, isMany, sourceOf(fileList) }          it holds files given to it
    anythingElse:  kept as written                                  for a host or a later feature
  },
})
```

These names are **standard**: the page knows their shape, normalizes them at registration (`comp-expose.js`, `compExposeNormalize`; a wrong shape fails there, not later in some reader), and reads them where it needs them. Every other name is **non-standard**: kept exactly as declared, read by whoever knows it through `compExposeGet(definition, name)`, so a host application or a feature that does not exist yet can hang its own facts on a component without a change to the registry. A legacy definition (a bare React component in `compById`) exposes nothing and gets the defaults of every standard name. The standard names are read through small accessors rather than by reaching into the definition (`compMetaGet`, `compIconGet`, `compViewModeListGet`, `compEditModeListGet`, `compSourceDefaultGet`, `compBlockTextRead`, `compApiListGet`, `compObjectViewGet`, `compExposeGet`); for a component that exposes nothing they return the defaults described below. Whether a component can stand as a block of a document (at its top level or in the text of a list item) is read from its placements by `compIsDocBlock` (`commentBlock` allowed, or no list); **what can stand so, a card of a card diagram holds** ([A component in a card](../package/cloud-dev-vis/doc/card-diagram-impl.md#a-component-in-a-card), checked over every component by `CardCompEntry.test.js` of cloud-dev-vis).

`blockTextRead` is for a component drawing a block written in a form of its own, not its marker and a fence: `Code` reads a fenced code block (its lines, their language, the view and the title of its info string), `MathBlock` reads `$$` lines (its formula). What holds a block of a document as data (a card) takes such a block by it, never by a list of forms of its own.

The exposures of the components registered by the package are kept beside the component when it has an editor of its own (`image-expose.js`, `image-grid-expose.js`, the demo `StockTable`), and in `comp-doc/registry/registry-expose.js` for the others; every component that can start a block of a document exposes a label, a description, an icon, and a `sourceDefaultCreate`.

### Metadata (`meta`)

Facts about the component that are not modes or drawings, as one object, so that a new fact is one more key of it and not one more option of `compDefine()`:

| key | default | meaning |
| --- | --- | --- |
| `label`, `description` | — | how the component is presented to a reader, where the page lists components (the insert menu and its search, the mode menu's reasons) |
| `isInsertCommon` | `false` | the insert menu lists the component directly in its row of components; every other component is found through the menu's search ([Creating a block](doc_page_impl_edit.md#floating-controls)). Where it stands in the row and among the results is not the component's to say: it is its rank, given by the config of the page (`EditInsertRankByEntry`, `component:{tag name}`), so a doc page places its own components ([The order of the insert menu](doc_page_impl_edit.md#the-order-of-the-insert-menu)) |
| `isReadOnly` | `false` | nothing of a block of this component can be edited from the page: it has no edit mode at all, the toolbar's Edit button is greyed out, a click does not enter it, and the mode menu, when the block has one for its view modes, says so. For a component that displays what the page knows (every tag, the resolved config) and has no data of its own |
| `isEditSourceAccepted` | `true` | the built-in `source` edit mode is offered for its blocks ([below](#view-modes-and-edit-modes)). `false` for a component whose source must not be edited by hand, when it declares edit modes of its own |
| `isEditEnterButtonOnly` | `false` | a block of it enters edit mode only through an explicit control: the toolbar's Edit button, or an edit mode chosen in the mode menu. A click on the block does not enter it even when `EditBlockEnterMode` is `click`, and a focus shift from the neighbor block (the arrow keys) stops before it. For a component whose view takes clicks itself (selecting cells of a sheet), where entering by click would turn every interaction into an edit session |
| `isAssetOnly` | `false` | its data lives in the asset service layer only and is never written inline in a document: a block of it is always an asset reference ([Asset-only and not-in-doc](#asset-only-and-not-in-doc)) |
| `isEditAssetAccepted` | `false` | its own edit modes also edit the data of an asset reference, at the head of an item in a writable store, saving into the item ([Asset-backed component drafts](doc_page_impl_edit.md#asset-backed-component-drafts)). An opt-in, not a restriction: inline data stays displayed, edited and inserted as before. Without it (and without `isAssetOnly`) a block whose data is an asset is edited as source only. The component declares `isAssetAware` too, to receive the reference and the version's metadata. `DiagramER` and `DiagramDataverseEntity` declare it |
| `isNotInDoc` | `false` | it cannot be a block of a document at all, because it renders elsewhere (a side-panel item); the insert menu does not offer it and a block of it shows an error ([Asset-only and not-in-doc](#asset-only-and-not-in-doc)) |
| `isEditSlashEnabled` | `false` | a block of it offers the [slash mode](doc_page_impl_edit_slash.md) while it is edited as source: `/` opens the menu of slash actions (`/link …`). The default editors of paragraphs and lists (`Paragraph`, `List`) declare it; a component whose source is prose can too ([Which blocks offer it](doc_page_impl_edit_slash.md#which-blocks-offer-it)) |
| `slashName`, `slashAliasList` | — , `[]` | the names that put a block of it at the caret in the [slash menu](doc_page_impl_edit_slash.md#components-in-the-slash-menu) (`/meeting-zoom-instance`), with the text of its default source; letters, digits, `-` and `_`, starting with a letter. Without a `slashName` it is not in the slash menu |
| `isFlowCanvas` | `false` | it draws a canvas of React Flow itself (the diagram components): a card of a card diagram holds it as a **tile**, its canvas drawn in a dialog, since React Flow reads the handles of a node from everything inside it ([A component in a card](../package/cloud-dev-vis/doc/card-diagram-impl.md#a-component-in-a-card)). It never keeps a component out of a card: a card holds every component a document holds as a block |
| `assetManage` | — | `{ role, folderPrefix }`: an instance of the component whose data is an asset item **fully manages** the items of other instances (a card diagram, the data of its cards). They name it as their `manager` with this `role`, which alone decides the relation; `folderPrefix` names the folder they lie in with it by convention, `{folderPrefix}{its item id}`, which decides nothing ([Managed items](doc_page_impl_asset.md#managed-items)) |
| `assetSaveMode` | — | `inPlace` or `newVersion`: the save mode an asset item gets when the page creates it for a block of this component (from the insert menu, or by **to asset**). Without it the item has no save mode, which saves in place ([Save modes](doc_page_impl_asset.md#save-modes)). Only the creation reads it; the item's own mode decides every later save |
| `insertObjectPick` | — | `{ typeList, isCreateOffered }`: its block names an object of the [object registry](doc_page_impl_obj.md) of these types, so the insert menu asks for the object first (a search limited to them, and with `isCreateOffered` the creation of a new one) and calls `sourceDefaultCreate` with `env.objectRef` ([Creating a block naming an object](doc_page_impl_edit.md#creating-a-block-naming-an-object)). `ObjectFrontend` declares it |
| `configDefineList` | `[]` | the shape of its component-level config: which keys exist, their types, defaults, descriptions. Only the shape; the values come from the config layers and the document levels, and reach the component as `config.compConfig` ([Component-level config](doc_page_impl_config.md#component-level-config)) |
| `configPackage` | — | `{ name, label?, description?, configDefineList }`: the preferences of its package, one group declared once by the package and carried by each of its components that reads them; the values reach it as `config.packageConfig` ([Package-level config](doc_page_impl_config.md#package-level-config)) |

A component may add keys of its own to `meta`; they are kept beside the standard ones.

### Asset-only and not-in-doc

Two keys of `meta` restrict where a component's blocks can be, and both are enforced at the registry boundary (`RegisteredComp`), so every way a block reaches the page (comment block, MDX element, side panel, preview) gets the same answer:

```text
RegisteredComp(placement, definition)
  meta.isNotInDoc  and placement is a document one (mdx, commentBlock)
      -> error "cannot be used in a document"         checked before placementList,
                                                       so this is the message, not "not allowed here"
  placement not in placementList  -> error, as for any component
  meta.isAssetOnly and the data is not from an asset (configRuntime.assetInfo.isFromAsset)
      -> error: the data must be in the asset service layer; "to asset" moves it there
```

**Not-in-doc** marks a component that is rendered by something other than a document: `SidePanelItem` (and its demo) draws the items of the side panel. The insert menu leaves such components out (`edit-template.js`).

**Asset-only** marks a component whose data is too large or too opaque to be part of a document's text, and has a history of its own: a workbook. Its `sourceDefaultCreate` still returns `{ lang, raw }`, but that is the data of a new *asset item*, not of a fenced block; `{ text }` is refused as a wrong shape when the factory is called (`compSourceDefaultGet`), since it could only be written inline. The edit layer builds on this ([Asset-only components](doc_page_impl_edit.md#asset-only-components)): the insert menu creates the item and then writes the reference block; the component's own edit modes edit the referenced data and save into the item; the block's lines are the reference. An asset-only block whose data is inline anyway (written by hand) renders the error, and its declared edit modes are greyed out with the reason, while the toolbar's **to asset** stays available to repair it. An asset-only component declares `isAssetAware` too, since it needs the reference (and the version's metadata) to save.

The dashboards of [service instances](doc_page_impl_service_dashboard.md#dashboards-in-the-registry) are asset-only components the page defines itself, one per `service/{templateName}/{dashboardId}` id (`componentType: 'serviceDashboard'`, `meta.isServiceDashboard`), found by `compDefinitionGet` without a `compRegistry` entry. Their item holds the instance a dashboard shows and the dashboard's own state, saved in place by the dashboard while it is read; they declare no edit mode and no `source` mode, since there is nothing of them to edit in a session.

### Icons

An icon is a React component drawn at any size: `size` for a square, or `width` and `height` separately. A rectangular size draws the icon in the largest square that fits, centered: the svg has a square `viewBox` and `preserveAspectRatio="xMidYMid meet"`, so the drawing is never stretched. `compIconDefine(drawing, { viewBox, isStroke })` in `comp-icon.jsx` builds such a component from svg elements, with the stroke attributes of the page's line icons (or filled shapes with `isStroke: false`), in the current text color; the lucide icons of `frontend/UICommon.js` already satisfy the contract and can be exposed directly. A component exposes one icon for itself (`expose.icon`) and may give one to each view mode and edit mode. The page draws them in the insert menu beside the component's name and in the mode menu beside each mode, at whatever size the place needs, which is why they are declared as drawings and not as fixed images. A component without an icon is drawn with `compIconDefault` (a block inside a block), so every entry of a list of components has one (`compIconGet`).

### View modes and edit modes

A component can display the same data in more than one way, and can let an author change the data in more than one way. Both are **modes** the component exposes, each a list with one default, and the page offers them in one place: the **mode menu** of the block, opened from the button next to the block's label in its toolbar (and in the bar of its editor), while the document is in edit mode:

```text
  [StockTable] [≡ modes] [✎] [+↑] [+↓] [˄] [˅] [🗑]
               ┌────────────────────────────┐
               │ VIEW MODE                  │
               │ ▦ Table   [current, default]│  ◄ applied at once: the block re-renders
               │ ▥ Summary                  │
               │ EDIT MODE                  │
               │ ⌶ Cells   [default]        │  ◄ opens the block in that mode
               │ ⌨ Source  [built-in]       │
               └────────────────────────────┘
```

**View modes** (`viewModeList`) are ways of display: a table and its summary, a diagram fitted to its box and at its own size. The reader's choice for a block is kept by the edit layer for the document session (`DocEditStore.blockViewModeById`, by block; dropped when the number of blocks changes, since the indices then name other blocks) and handed to the component as `config.viewMode`, the id of the mode to render; without a choice the component receives its default mode, and a component without view modes receives no `config.viewMode`. **The default may depend on where the block stands**: a block of a list item has a place (`config.place`: `listItem`, the whole text of the item, or `inListItem`, among its text; none for a block of the document), and so has a block a card of a diagram holds (`card`: the whole of the card, its box the card's, [A component in a card](../package/cloud-dev-vis/doc/card-diagram-impl.md#a-component-in-a-card)), and a mode that names that place in `isDefaultInPlaceList` is the default there before the one marked `isDefault` (`compViewModeDefaultIdGet(definition, place)`). A compact view as the default inside lists is declared so; the code blocks of a document have their views by place the same way, from config keys ([Which view a block gets](doc_page_impl_mdx_code.md#which-view-a-block-gets)). The component renders the mode it is told and keeps no mode state of its own, so the menu and the block never disagree. A display variant that the author writes into the data (the `displayMode` of an `Image`) is data, not a view mode: it has an authored default per block, which a list declared once per component cannot express.

**Edit modes** (`editModeList`) are ways of changing the data in place: the fields of an image, the cells of a table, pasting into the slots of an image grid. One mode is **built-in** and belongs to the page, not to the component: `source`, the lines of the block as written, edited by the default editor of the block's kind. Every block has it unless its component says otherwise:

```text
edit modes of a block of component X  (compEditModeListGet)
  X.meta.isReadOnly              -> none: the block cannot be edited
  else X.editModeList            -> the declared modes, in order
       + 'source' (built-in)     -> unless X.meta.isEditSourceAccepted is false
  default: the declared mode marked isDefault, else the first declared, else 'source'

a block without a component      -> 'source' only
a block whose data is an asset   -> 'source' only; the declared modes are listed greyed out,
                                    since the lines of the block are the reference and the data
                                    is edited through the asset panel (doc_page_impl_asset.md#edit-mode)
  … unless X.meta.isEditAssetAccepted
                                 -> the declared modes, editing the referenced data, when the block
                                    reads the head of an item in a writable store; greyed out with
                                    the reason otherwise (a pinned version, a read-only store)
a block of an asset-only X       -> the declared modes, editing the referenced data, when the block
                                    reads the head of an item in a writable store; greyed out with
                                    the reason otherwise (inline data, a pinned version, a read-only
                                    store). 'source' (the reference) only if X accepts it
```

A session of the edit layer is therefore always *a block in one edit mode* (`session.editModeId`). The Edit button and a click open the block in its default mode; the mode menu opens it in the chosen one, reported as the same `editBlockEnterRequest` with `editModeId`; choosing another mode while the block is open saves the session and opens the block again in it. The component's editor learns its mode as `config.edit.modeId` and branches on it when it has more than one; a component with a single mode of its own can keep branching on `config.isEdit` alone. How the editor is chosen, what it receives and reports are specified in [In-place editing](doc_page_impl_edit.md#component-edit-mode).

**Every edit mode enters without moving the page.** Whichever mode a block is opened in, declared by the component or the built-in `source`, and whether it is entered from view mode or from another edit mode, the height of the block and everything below it stay where they were: the mode makes the block's own content editable in place and floats everything else, exactly as the built-in `source` mode does. This is a convention of every mode a component declares, not a property of one editor; a mode that needs more room than the view (a form, a list of fields, a preview) puts that room into its floating panel or lets it extend over the next block, never into the flow. The rules an editor keeps for this are in [Text blocks and edit mode](#text-blocks-and-edit-mode), and the rule itself is [the no-jitter rule](doc_page_impl_edit.md#in-place-editing-and-the-no-jitter-rule).

**Every edit mode is complete where it stands.** A mode lets the author change every value of the component where it is drawn, **add** every value or entry that can be missing on the component itself (a `+` where it goes, its field open at once), and **remove** one there (kept empty, or from its right-click menu); a value with no place of its own (a link behind a button) is typed at the thing standing for it. A floating bar, the edit card of a card of a diagram or any form is for properties, never the only way to a value: [Editability](doc_page_impl_edit.md#editability-everything-a-reader-sees-is-edited-where-it-stands), with its test by the component alone.

The menu is offered where there is something to choose: a component block with more than one view mode or more than one edit mode. Its entries are greyed out when they cannot be chosen now (a write is pending, the data is an asset), each with its reason as its tooltip; a read-only component lists no edit mode and says so. The dropdown is the `Menu` of `@wwf971/react-comp-misc`, which the host injects as `config.components.Menu` like the settings panel; without it the button is not rendered.

Among the components of this folder, `Image` exposes the edit mode `fields` ([Text blocks and edit mode](#text-blocks-and-edit-mode)) and `ImageGrid` the edit mode `images`: a grid clicked in edit mode takes pastes into its slots and adds or removes slots, and its yaml is the built-in `source` mode one entry away, instead of the yaml being what a click shows. `DiagramER` and `DiagramDataverseEntity` expose `visual` beside `source` (`diagram-er-expose.js`, which also holds their starters), with `isEditAssetAccepted` and `isEditEnterButtonOnly`: the cells, settings and handles of the cards, and the nodes and connections of a diagram, are edited on the canvas, for inline yaml and for an unlocked asset head alike; a pinned reference or a read-only store greys the mode out. The interaction contract of that editor (the selection model, cells, rows, handles, connections, Escape in two steps, the save target) is **Card Editing** in [card-diagram-impl.md](../package/cloud-dev-vis/doc/card-diagram-impl.md#card-editing); the edit card is the host's `PropEditor` (`config.components.PropEditor`), with a plain form in its place when the host injects none. `DiagramPowerAutomate` and `DiagramBusinessRule` are `DiagramER` registered twice more with other starters and labels ([Power Platform Resource Nodes](../package/cloud-dev-vis/doc/power-platform.md#power-platform-resource-nodes)): a design of a flow of Power Automate steps, of a Dataverse business rule, drawn as cards of the same graph; both are listed in `registry-source-dependency.js` with the diagram's dependency collector. The demo `StockTable` of `example_doc/` exposes two view modes (`table`, `summary`) and the edit mode `cells`; the demo `TagListAllDemo` is read-only.

### Default source

`sourceDefaultCreate(env)` is the factory of the source a new block of the component starts with. Creating a block of a component always goes through it: the insert menu of the edit layer calls it for the document the menu is open in (`compSourceDefaultGet`), offers the component when it returns a source, under the tag name authors use, with its label, description and icon, and the chosen block is written to the document and opened in its default edit mode ([Creating a block](doc_page_impl_edit.md#floating-controls)). A factory rather than a fixed text, because what a good start may depend on where the block goes, and a component may ignore all of it. The components of the package start in the comment-block form in every document, md and mdx alike; only the components of the fumadocs theme, which are MDX elements and have no comment-block form, return `{ text }` for an `.mdx` document and nothing for an `.md` one.

**The comment style is fixed.** A component block is written as `<!--renderComp=Xxx-->` with its fenced block, and a comment block as `<!-- … -->`, in `.md` and `.mdx` documents alike; this is the authoring form of the project ([Graceful degradation](doc_page_impl.md#graceful-degradation-stipulation)) and it compiles in both formats. Nothing the page writes, no template, factory, or editor, may switch it to `{/* … */}` or another comment syntax, or pick a different marker by document format; the code that writes markers carries the same warning (`edit-template.js`, `registry-expose.js`, `comp-expose.js`, `remark-comment-comp.js`).

What a factory is given and what it returns:

```text
env = {
  compName,     the tag name the block is written with (compRegistry; a compatibility name maps to the same component)
  docPath,      the source path of the document (Index and SourceLink start with a link to it)
  docFormat,    'md' | 'mdx': an MDX element (Callout, Tabs) can start a block in an .mdx document only
  compConfig,   the component-level config of the document (doc_page_impl_config.md#component-level-config)
}

returns
  { lang, raw, props }   the comment-block form: the marker <!--renderComp=compName,props-->,
                         then a fenced block in lang (default yaml) holding raw
  { text }               the block exactly as written: an MDX element, or a marker before a node
                         that is not a fenced block (BlockSimple marks a quote)
  undefined              the component starts no block there: an MDX-only component (Callout, Tabs)
                         in an .md document
```

The returned shape is checked when the factory is called; a factory that throws or returns a wrong shape is reported in the console and its component left out of the menu, so one faulty component does not take the menu with it. A component without a factory cannot be inserted from the menu, only written by hand: the components a document writes only inside another one (`Tab`, `Step`, `Accordion`, `File`, `Folder`), markers of the next node (`Anchor`), inline components (`Tag`, `DocLinkInline`), the parts other components render through the registry (`FileIcon`, the cells, rows and header controls of the hierarchies), and what is not document content (`SidePanelItem`, `TagLabel`, the editors of the edit layer). A component declared `isNotInDoc` is left out of the menu even with a factory.

### Apis

A component offers operations on its blocks to whoever works the page programmatically, the command palette, a hotkey or an AI agent, through `expose.apiList`: definitions made with `apiDefine()` (or their options), each with a `name`, registered as `{compId}/{name}` in the [unified api registry](doc_page_impl_api.md#the-apis-of-a-component) while the component is in the component registry, and gone with it. An api's `run(context, params)` receives the context of every api plus `context.comp = { compId, definition }`, locates its block like the document apis do (an index, or the `id` of the marker), and reads and writes through the same paths as the page (the event layer for a change). `TestCaseTable` exposes `tableGet` and `resultRecord` (`TestCaseTableApiList.js`): reading a table and recording a result as a click on a cell would, which is how an agent that checked a feature records its check.

### Object views

A component that draws objects of the [object registry](doc_page_impl_obj.md) says which: `expose.objectView`, `{ typeList, contextList, priority }`, the object types it draws (and every subtype of them) in which contexts (`icon`, `inline`, `card`, `block`), checked at registration like the other standard names. Such a component renders in the placement `objectView`, with `data: { ref, descriptor }` and `config.objectView: { context, isEditAllowed, editUnavailableReason, note }`, and asks for a change of the object with `objectUpdateRequest`. Which view draws an object is the page's choice, not the object's: the nearest of its types wins, then the priority, and the fallback view, registered for `core.object`, draws every object nothing nearer draws ([Object views](doc_page_impl_obj.md#object-views)). A component of a doc page or a package becomes a view the same way, and a service template's module carries views too (`expose.compList` of its script). The views of the package are `common/ObjectViewFallback`, `ObjectViewCollection`, `ObjectViewConfig` and `ObjectViewDocument` (`comp-doc/object/`), and `ObjectViewFrontend` and `ObjectViewFrontendInner` for the frontend objects and what is inside one; the components a document writes to place objects are `ObjectView` (also inside a line of text: a marker and the reference as inline code, the placement `commentInline`, which the slash action `/object` writes: [Writing a reference](doc_page_impl_obj.md#writing-a-reference)), `ObjectList`, `ObjectGroup` and `ObjectSearch` ([Search](doc_page_impl_obj_search.md)), and `ObjectFrontend`, the entry component of a [frontend object](doc_page_impl_obj_frontend.md#the-entry-component), which renders the component of a mode of its type in the placement `objectFrontend`.

### Inner paths of frontend objects

A component that knows what is inside the frontend objects of some types, when that is not their data items, says so: `expose.objectInner`, `{ typeList, resolve({ service, path }), complete({ service, text }) }`, checked at registration. `resolve` says what an inner path names in an object, `complete` lists the candidates completing a typed one; `service` is the api of a mode of the object asked about. The frontend object service layer asks the component of the nearest type, and reads the paths of the object's assets when no component answers ([Things inside an object](doc_page_impl_obj_frontend.md#things-inside-an-object-inner-paths)). It is what the object registry asks when a reference into an object is drawn or typed (`/object`), so a type usually exposes it on the mode that shows its things. The mode Information of the package cv exposes it for the values of a profile.

### Portals

A component that can draw a **portal**, a whole-window app of a frontend object, says so: `expose.portal`, `true` or `{ deviceList, switcherPlace }`, checked at registration (`compPortalGet(definition)` reads it). It renders in the placement `portal`, with `data { ref, portalId, param }`, `config.portal` (the portal, the place inside it, its own reading and editing, the other portals) and `config.objectFrontend` (the api of the object providing it). Which objects provide which portals with it is not the component's to say: a type declares them (`portalList`), or an object does (`portal.yaml`). A component may be a mode and the component of a portal at once ([The component of a portal](doc_page_impl_portal.md#the-component-of-a-portal)).

### Pagination

A component whose data can be laid out on pages of a fixed size says how, in `expose.pagination`, checked at registration like the other standard names: the flow its data makes (`pieceListGet(data, context)`: pieces `{ type, data }`), and per type of piece how it is drawn (`Render({ data, layout })`), where it may be cut (`split(data, { space, measured })` -> a head and a tail, both data) and whether a cut head is drawn to the bottom of its page (`isFilledOnSplit`). A pagination environment (`PageFlow`) measures the pieces, places them on pages, previews, prints and downloads them; the component never measures the page itself. The design, the rules a piece type keeps and printing across browsers: [Pagination](doc_page_impl_pagination.md). The first component declaring it is the sheet of the package cv; `compPaginationGet(definition)` reads it.

## Component styles

A component family keeps its stylesheet in its folder (`Image.css`, `TableHierarchy.css`), imported by the component, with class names of its own. The controls of its editor and panels — buttons, badges, hints, error messages, spinners — use the shared classes of the page (`.doc-button`, `.doc-button-icon`, `.doc-error`, `.doc-spin`, ...) and add a class of their own only for what differs, such as a size; a look the component needs that another component already has becomes a shared class instead of a copy. The shared classes, where they live, and how they win over Tailwind and lose to a component's own rules: [Shared styles](doc_page_impl.md#shared-styles).

## Component names

Component and file names carry no `Doc` prefix: inside a document every component is already a document component, so the prefix adds no meaning.

| Tag name | Folder | Compatibility tag name |
| --- | --- | --- |
| `FileTree` | `file-tree/` | `DocFileTree` |
| `Index` | `index/` | `DocIndex` |
| `MultiLang` | `multi-lang/` (`MultiLangEntry.jsx`) | `DocMultiLang` |
| `Image` | `image/` | `DocImage` |
| `ImageGrid` | `image-grid/` | `DocImageGrid` |
| `DiagramText` | `diagram-ascii/` | `DocDiagramText` |
| `DiagramMermaid` | `diagram-mermaid/` | `DocDiagramMermaid` |
| `ExcelUniver` | `excel-univer/` | |
| `BlockSimple`, `Block` | `block-simple/` | |
| `BlockMdx` | `block-mdx/` | |
| `Tag`, `TagLabel`, `TagOverview` | `tag/` | |
| `Anchor` | `anchor/` | |
| `BlockQA` | `block-qa/` | |
| `FileDownload`, `FileIcon` | `file-download/` | |
| `TableHierarchy`, `TextInfoCell`, `TableCapabilityCell` | `table-hierarchy/` | |
| `TestCaseTable` | `test-case-table/` | |
| `ListHierarchy`, `ListSupportedToolsRow`, `ListToolsControls` | `list-hierarchy/` | |
| `SwitchView` | `switch-view/` | |
| `ProxyConnectionDiagram` | `proxy-connection-diagram/` (with `diagram-interactive/`) | |

`Anchor` declares fragment ids for the node after it rather than displaying content. Compilation handles it before other comment components; see [Navigation design](doc_page_impl_nav.md#fragment-targets-titles-and-declared-ids).

Some components render their parts through the registry rather than importing them, so a document can name another registered component for a part. Each part has its own placement:

| Placement | Rendered by | Built-in components |
| --- | --- | --- |
| `fileDownloadIcon` | the icon of a `FileDownload` card (`icon`, or `iconByExtension` and `iconFallback` of the component config) | `FileIcon` |
| `tableCell` | a cell (`cellComponent` of a column or a cell) or a row label (`labelComponent`) of `TableHierarchy` | `TextInfoCell`, `TableCapabilityCell` |
| `hierarchyRow` | a row of `ListHierarchy` (`rowComponent`) | `ListSupportedToolsRow` |
| `hierarchyHeader` | the header controls of both hierarchies (`headerRight`) | `ListToolsControls` |

`SwitchView` shows the same data through several block components, one per view, rendered in the placement `commentBlock`. Its build-time collector hands every view to the collector of its component, so links in views that are not shown are still discovered; `BlockQA` collects its Markdown questions and answers. `TestCaseTable` is a test specification drawn by the view of `TableHierarchy` (`TableHierarchyView`, with a `cellRender` for its confirmation cells), so grouping and the registered cells are the hierarchy's; its collector names the evidence document of every recorded result (`comp_test_case_table.md`). `FileDownload` names its file as the dependency of an asset made from its data, like the `src` of an `Image`. `ProxyConnectionDiagram` is a fixed diagram, not driven by data: the text of its block is only what a plain Markdown viewer shows. The usage of each component is described beside it (`comp_block_qa.md`, `comp_table_hierarchy.md`, `comp_list_hierarchy.md`, `comp_switch_view.md`, `comp_math.md`).

Some components read host settings from `config`, supplied by the application through `DocPageMdx` `config.compConfigHost` (see [Component registry](doc_page_impl.md#component-registry)): `Image`, `ImageGrid` and `FileDownload` resolve `src` through `assetUrlGet`, `DiagramMermaid` loads Mermaid through `mermaidLoad` and resolves lane icons through `assetUrlGet`, and `ExcelUniver` loads Univer through `univerLoad`. The block components, `BlockQA` and `MultiLang` receive the shared `MdxRenderer` from their package registry definitions, so nested Markdown has the link, math and component behavior of the document body.

Documents and consumer code written with the old names keep working:

- Each component module exports both names, for example `export { FileTree, FileTree as DocFileTree }`. `IndexData.js` also keeps `docIndexLanguageListGet` and `docIndexStructuredDataGet`.
- The package registry keeps the old component ids (`common/DocFileTree`, `common/DocIndex`, `common/DocMultiLang`, `common/DocImage`, `common/DocImageGrid`, `common/DocDiagramText`, `common/DocDiagramMermaid`) as aliases of the new definitions, so existing consumer `compRegistry` entries still resolve.
- The demo `config.yaml` maps both tag names to the same id.
- Code that recognizes a component by tag name before the registry is involved accepts both names: the multilingual heading marker and compile callbacks (`multiLangCompNameList` in `MultiLangData.js`), and the build-time attachment finders for `Image`, `ImageGrid`, and `DiagramMermaid`. Consumer callbacks keyed by tag name, such as `compile.languageListGetByComponent`, must list every tag name in use.

`DocLink`, `DocLinkInline`, and `DocComp` keep their names. In `DocLink`, "Doc" means "link to a document", as opposed to `SourceLink`; `DocLink` and `DocComp` are also element names emitted by the remark plugins that custom recognizers rely on.

## Components of a doc page

The diagrams of node cards (`CardDiagram`, `DiagramER`, `DiagramPowerAutomate`, `DiagramBusinessRule`, `DiagramDataverseEntity`; the compatibility tag name `DocDiagramER` is mapped by `config.yaml`) are not in the table above: they are components of the package `package/cloud-dev-vis/`, which the demonstration workspace imports, mounted by manifests as described below ([its root document](../package/cloud-dev-vis/doc/README.md)).

A doc page carries the components its documents use, so that a doc page which needs a component of its own (a demonstration, a domain-specific block) is included by another doc page or deployed alone without touching the host's registry or `config.yaml`. The plugin finds them by the [doc page folder convention](doc_page_impl_dir.md): the folder `comp-mdx/` in the metadata folder of the doc page (`.doc-page/comp-mdx/`) is its component folder, or the folders named by `.doc-page/comp.yaml` (`folderList: [./comp-mdx, ../widgets]`, paths relative to the file); the entry may say `comp: { file }` for another config file, or `comp: false` for none, like `asset` and `service`. The component folders are code, never documents: whatever source rule collects the folder around them, their files are not in the file manifest nor in the folder manifest, and a change in them is handled by vite's own hot module replacement, not by a reload of the page ([the folders a doc page keeps out by convention](doc_page_impl_source.md#the-folders-a-doc-page-keeps-out-by-convention)).

Inside a component folder, a manifest `comp.yaml` describes the components: one at the folder root listing several, and any number in its groups, folders by function at any depth (`comp-mdx/{group}/…/comp.yaml`, [Groups](doc_page_impl_dir.md#groups-in-a-component-or-template-folder)); every manifest found is read, a folder before the folders inside it, `node_modules/`, `dist/` and dot folders skipped. Its grammar (`plugin/doc-comp-config.ts`):

```yaml
compList:
  - tagName: StockTable                   # the tag documents write
    id: specific/StockTable               # the registry id; default {docPageAlias}/{tagName}
    entry: ./StockTable.jsx               # the module, relative to the manifest
    export: StockTable                    # its export (default: the tag name): a compDefine()
                                          #   definition, or a React component
    defineOptionsExport: stockTableDefineOptions
                                          # optional: an export of the same module holding the
                                          #   options of compDefine(Comp, options) when the export
                                          #   is a plain component (placementList, expose, dataBuild...)
```

A mapping without `compList` is one entry. An entry may also name the **build-time dependency extractor** of its blocks, `dependencyCollect: { entry, export }`: a function of a module free of React and browser apis that reports the files and nested components a block refers to (and, through `assetRefCollect(raw, { compName, part, label })`, the asset items its data names for components of their own: the cards of a diagram, a use of the item in the [usage index](doc_page_impl_asset.md#usage)), as the extractors of `registry-source-dependency.js` do for the package's components; the plugin loads it when the configuration is resolved (a new one needs a restart) and keys it by the entry's id, so a pruned build keeps what a component of a doc page or of a package reads. `tagName` is a `compRegistry` entry: a built-in name such as `SidePanelItem` replaces the default, exactly as a `compRegistry` entry of `config.yaml` does. Every problem of a manifest (a tag name that is not an identifier, a module not found, an unknown key, a tag name or an id declared twice) is reported with the file and the place under the prefix `[doc-comp]` and skips that entry, never the page; the manifest files and `.doc-page/comp.yaml` are configuration, so a change, an addition or a removal regenerates the manifest of the page. The exposure of a component of a doc page lives beside the component (an exported `xxxDefineOptions` of its module, or a small `xxx-define.js` next to it), not in the package's `registry-expose.js`.

**Mounting.** The virtual module `virtual:doc-source` imports every module a manifest names as a static import, so a build bundles it and the development server hot-replaces it, and exports the mounts as `docCompMountList: [{ docPageAlias, tagName, id, export, defineOptionsExport, entryFile, module }]`, in loading order of the doc pages (root ones, included ones, temporary mounts). The host hands the list to `DocPageMdx` as `data.compMountList` (it is data of the doc pages, like the manifests, not host policy; `main.jsx` passes `docSource.docCompMountList`), and `compMountByIdBuild` (`comp-doc/registry/comp-mount.js`) turns it into registry definitions keyed by id: the export is a definition made with `compDefine()` and is taken as it is, or a React component, defined with the options of `defineOptionsExport` (none: a plain definition); a missing export is reported (`[doc-comp]`) and left out. The registry of the page is then the package's `compById`, the mounted definitions over it, and the host's `config.compById` over both.

**Components of a package.** A package the workspace imports carries components the same way, in its fixed folder `comp-mdx/` ([Packages](doc_page_impl_package.md)); the default id of its entries is `{packageName}/{tagName}`, and its mounts carry `packageName` where those of a doc page carry `docPageAlias`. The doc pages are read before the packages, so of one tag name declared by both the doc page's wins.

**Precedence of tag names.** `compIdResolve()` stays the single place a name becomes an id, and it reads `configDoc.compRegistry`: the plugin writes the tag names of the mounts into that mapping over the entries of `config.yaml`, so a doc page's own tag name wins over `config.yaml` for that name, and the entries `config.yaml` alone declares stay. Two doc pages declaring one tag name (or one id): the first loaded wins, with a warning. The dashboards of service instances are still resolved by their id alone ([Dashboards in the registry](doc_page_impl_service_dashboard.md#dashboards-in-the-registry)).

The demonstration follows the convention, its components grouped: `example_doc/.doc-page/comp-mdx/comp.yaml` mounts `DemoCounter`, `TagListAllDemo`, `CompStateListDemo`, `DocConfigDemo`; `panel/comp.yaml` the side-panel item hook `SidePanelItemDemo` under the built-in name `SidePanelItem`, and `SourceLink`; `table/stock-table/comp.yaml` (a group in a group) `StockTable`; all under the ids `specific/...` the documents and the build-time link collector (`registry-source-dependency.js`, keyed by id) know. `SourceLink` is a package component (`built-in/comp-mdx/source-link/`) that needs the panel component framing its popup, which is host configuration: the package does not register it; the demonstration binds it to `DocPanelStandalone` (`comp-doc/popup/`, the panel of the standalone entry) in `example_doc/.doc-page/comp-mdx/panel/SourceLinkDemo.js` (re-exporting the component with its `sourceLinkDefineOptions`) and mounts it from there. `DocPanelStandalone` itself is host configuration (`compConfigHost.panelComponent`), imported by `main.jsx`, not a document component. `main/config.yaml` `compRegistry` names none of them.

## A component that fails to draw

A component throwing while it draws (data of a shape it did not expect, a bug) fails **alone, at its place**. The registry boundary catches it (`RegisteredComp` is a catch around the boundary itself): the component is replaced by one line saying which component failed and why, with **Draw again**, and nothing else of the page changes. Without the catch, React unmounts the whole page, and one block of a document would take the side panel and every other block with it.

```text
RegisteredComp  ─┬─ draws the component                    every block, mode of a frontend object, view of an object,
                 │                                          side-panel component, preview: each is caught on its own,
                 │                                          one inside another inside it
                 └─ it throws  ->  "{name} failed to draw: {message}"  [Draw again]     .doc-comp-failed, in spans: it
                                    the error in the console too                         may stand inside a line of text
                    tried again    on Draw again; on other input: another component, a new text of the block, other
                                   data handed to it (a mode switched, other parameters). data the component reads
                                   from elsewhere (an asset) is not seen: Draw again, once it is put right
```

The catch is the last resort, not the way to report a problem of the data. A component that can tell what is wrong says so itself, where the reader looks, and draws what it can: a frontend object's mode reads the data of its kinds defensively, since nothing checks it on the way in ([What a type accepts](doc_page_impl_obj_frontend.md#what-a-type-accepts)), and leaves out and names what it cannot draw.

## Component data reference

A component can reuse the authored data of another component instead of repeating it. The source component is marked with a document-unique `id`; the reusing component names it with `dataRef`. A typical use is a family of diagrams that draw different overlays above the same file tree: the tree is written once, and each diagram references it as its background.

````markdown
<!-- comp-file-tree.md: the source -->
<!--renderComp=FileTree,id=example-project-tree-->
```yaml
tree: [...]
```

<!-- another document: the reference, with optional local data -->
<!--renderComp=FileTree,dataRef=comp-file-tree.md#example-project-tree-->
```yaml
maxHeight: 8rem
```
````

In `.mdx`, the same reference is a property: `<FileTree dataRef="comp-file-tree.md#example-project-tree" />`. `dataRef` is always a component property (a comment key or an MDX attribute), never a key inside the YAML block, because the host resolves it before the component parses its own data.

`dataRef` reuses data that is authored in some document. Data that belongs to no document, or that should have a history of its own, goes to the [asset service layer](doc_page_impl_asset.md) instead: the component block holds a reference (a fenced block in the language `asset`) in place of its data, and the host resolves it to the referenced version's text before the component sees its input. The two mechanisms are resolved by the same runtime boundary (`RegisteredComp`) and compose in one direction: an asset-backed component can carry a `dataRef`, since the reference is resolved first and the resolved text is normalized as authored data.

### Reference grammar

```text
dataRef = {document target}#{component id}

~root/a.md#tree        source path (~page:root/... in another doc page)
./a.md#tree, ../a.md   relative to the referencing document
xx/a.md#tree           path suffix
a.md#tree              file name
@first/{itemId}#tree   first document of a side-panel item
#tree                  component in the referencing document
```

The document part uses the document-link grammar of [Navigation design](doc_page_impl_nav.md#link-recognition-and-target-resolution), resolved by the same function. The fragment, which selects a place in a link, selects a component here. A data reference reads data and does not navigate, so the referenced document must be collected in the source but does not need a side-panel item. A file-name or suffix target matching several documents uses the first match in source order and shows a warning listing all matches, like an ambiguous side-panel item.

### Resolution flow

```text
RegisteredComp: data.dataRef present?
  no  -> render the component as usual
  yes -> CompDataRefHost
           -> useCompDataRef(dataRef, sourcePath)
                -> DocStore.compDataRefLoad()   load + compile the referenced document
                -> DocStore.compDataRefQuery()  observable result
                     -> docTargetResolve()       shared with DocLink
                     -> componentQueryByPath()   shared with the part index
                     -> compInputNormalize()     the data the referenced component itself receives
           -> validate, then render the component with data.dataRefResolved
```

The referenced document is compiled through the normal `DocSourceStore.loadDoc()` cache. Compilation records every id-marked comment-block component of the document, which is the same lookup used to locate a hosted part index. The referenced data is normalized by `compInputNormalize()`, the function `RegisteredComp` uses for every invocation, so the reusing component sees exactly the `data` the referenced component itself receives (properties, `raw`, `lang`).

### Component interface

A component opts in by declaring the component types it accepts. A component that is referenced declares its own `componentType`:

```javascript
compDefine(FileTree, {
  componentType: 'fileTree',
  dataRefTypeList: ['fileTree'],
  placementList: ['mdx', 'commentBlock'],
})
```

After validation, the component receives its own data plus `data.dataRefResolved`:

```text
data.dataRefResolved = {
  target,          authored dataRef
  docPath,         source path of the referenced document
  componentId,     id of the referenced component
  compName,        authored tag name of the referenced component
  compId,          resolved registry id
  componentType,   declared type of the referenced definition
  data,            normalized data of the referenced component
}
```

How referenced and local data are combined belongs to the component. `FileTree` parses both with the same parser, uses the referenced data as the base, and lets local top-level keys override it; `tree` is replaced as a whole. A local block containing only a YAML comment is valid when `dataRef` is present. A local block containing only `annotations` keeps the referenced tree as its background and draws its own overlay above it (see [File tree annotations](#file-tree-annotations)).

A component that needs more than one reference, or a reference chosen by its own data, calls `useCompDataRef(target, { sourcePath: config.sourcePath })` from an observer component. The hook is exported from the package entry and returns the same result object as `DocStore.compDataRefQuery()` (`status`, `message`, `warning`, `componentType`, `data`, ...). The component is then responsible for its own type checks and messages.

### Errors and warnings

Problems are shown in place of the component, together with the authored `dataRef`, so the author sees the failure where it was written:

- the component definition declares no `dataRefTypeList` (legacy plain-function components cannot accept references either);
- `dataRef` is empty, not a string, or has no `#component-id`;
- the document is not found in the source;
- the document fails to compile, or the id is missing or duplicated in it;
- the referenced component is not registered;
- the referenced `componentType` is not in `dataRefTypeList`;
- a component references its own id.

While the referenced document is compiling, a neutral loading line replaces the component. An ambiguous document target shows a warning above the rendered component.

### Constraints

- Only comment-block components with an `id` can be referenced. MDX component properties are JavaScript expressions evaluated at render time, so they are not available before the referenced document is rendered.
- References are resolved one level deep. If the referenced component itself has a `dataRef`, its data is delivered unchanged, including that `dataRef`; the host does not follow chains. Likewise, a referenced component whose data is an asset reference delivers the reference text, not the asset text: an asset-backed block is not a `dataRef` source, both documents should reference the store.
- With `pruneSourceToSidePanel`, a statically authored `dataRef` keeps the referenced document in the deployed manifest without a side-panel item (see [Source pruning for deployment](doc_page_impl.md#source-pruning-for-deployment)). A `dataRef` written as an MDX expression is not discovered and is reported at build time.

## Components and the asset service layer

A component's data may live in the [asset service layer](doc_page_impl_asset.md) instead of the document: the block holds a reference in place of its data, and the runtime boundary resolves it to the text of the referenced version before the component sees its input ([Resolution](doc_page_impl_asset.md#resolution-the-runtime-boundary)). How much a component has to do with the store is its own choice, in three degrees:

```text
unaware      nothing declared (the default)    any component works with a reference block the day it is
                                               registered, and never learns where its data came from
aware        isAssetAware                      knows its data is an asset (config.assetInfo), replaces it
             (assetDependencyListGet)          by request, asks whether it changed, declares what it depends on
asset-only   meta.isAssetOnly, isAssetAware    its data is never inline: a block of it is always a reference,
                                               and its own edit modes edit the item (#asset-only-and-not-in-doc)
```

The page and the files then keep a block and its item together as far as they can: the item records the component it is for, the page knows which blocks read which item, and it expects the two to come apart while it is not looking. Not every item is a component's data: the store is a general storage of versioned bytes ([Stores, items, versions](doc_page_impl_asset.md#stores-items-versions)), and an item may be an image file, notes, or the data of a tool that is not a block; the declarations below concern the items that are, and the page reads nothing wrong into one that is not.

### Component awareness

Not knowing where the data came from is the right default, and the wrong answer for a component that writes its data back. An Image that receives a pasted image must put the new `src` somewhere: into the lines of the document when the data is inline, into the head of the item when the data is an asset; and it should say which it is about to do. So a component may opt in. A definition registered with `isAssetAware: true` (`compDefine`) receives `config.assetInfo` on every render:

```text
assetInfo
  isFromAsset: false                         inline data (and the value in every other placement)
  isFromAsset: true,                         data of an asset version, set by CompAssetHost:
    store, itemId, name,                     the object
    versionIdRef,                              what the reference asks for: 'head', or a pinned version id
    versionId, versionIdHead, isHead,          the version read, and whether it is the head
    hash,                                      the hash of the bytes read
    saveMode, isLocked                         what a write to it would do, and whether it is allowed
    versionMetadata                            the metadata of the version read, {} without
                                               (doc_page_impl_asset.md#version-metadata)
```

The same information travels with the component's events as `source.asset`, so a store handling an event knows whether the block it concerns is a reference. A component that is not aware receives no `assetInfo` key and nothing changes for it.

What the component does with the knowledge is one request, not a write of its own: it emits `dataReplaceRequest { raw, lang? }` with the complete new data text (and, when it changes the language of its data, `lang`: the `lang` of the asset item, or the language of the fenced block written inline) ([events of the edit layer](doc_page_impl_event.md)), and `DocEditStore.dataReplaceApply` decides by the block the component is rendered in (`config.blockIndex`, which the edit body gives every block through `DocEditBlockContext`; in reading mode the marker line of the block, [Changing its own block](#changing-its-own-block)): a reference block updates the item's head (`itemUpdate`, by its save mode, with the dependencies derived from the new data; a block that is not found among the root-level blocks, one of a list item, still has its item updated, the dependencies of the head kept), an inline block is rewritten with the new data as its fenced content (`componentBlockTextBuild`, one block-replace operation). The component thus edits its data the same way in both cases and never calls the store or the edit api; `assetInfo` only lets it tell the author what will happen (`Image` writes "replaces the head of asset …" into its confirmation). The dependencies of an asset version come from the same definition: `assetDependencyListGet(data)` returns the paths the data names ([Dependencies](doc_page_impl_asset.md#dependencies)), the page resolves them against the document, and every write of the data (moving a block into the store, a data replacement) carries the list.

A component whose data has a **managed part** goes one step further: it does not hand over the whole new text, because part of it must not be written by hand. `TestCaseTable` keeps the result history of its cells that way (`comp-mdx/test-case-table/comp_test_case_table.md`): a result is a record with an operator, a time and an evidence document, appended and never edited, so the component reports `assetTestCaseResultRequest { caseId, testerId, result, operator, evidence?, timeTimezone, hashBase }` and the asset domain records it on the item through a route of its own, where the server writes the time and the id and resolves the evidence against the document ([the store api](doc_page_impl_asset.md#the-store-api)). Such a request is asset-only by nature (the record needs an item to live on; inline data cannot record), it is based on the hash the component read (`hashBase`, so a record by somebody else meanwhile is a conflict shown rather than written over), and the generic head write refuses a text that changes the managed part, so the asset panel's editor cannot rewrite it either. The document is never written for it.

### Changes made by others

An item can change without the component doing anything: another block reading it saves, its panel moves the head, an editor rewrites a file. Every block reading the item re-renders with the change the page hears of (a write through the page replaces the loaded item; a change of the folder is pushed by the development server as `doc-asset-change`), so a component that only renders its data needs nothing. A component that holds something derived from its data (a draft, an engine instance) and wants to be sure before it acts reports `assetRefreshRequest` (no data, routed to the asset domain, `DocAssetStore.eventHandle`): the item is read again from the store, every block reading it re-renders with what was read, and the answer says what the component's reference resolves to now, `{ versionIdHead, versionId, hash, isChanged }`, `isChanged` comparing with what it read (`assetInfo.versionId`, `assetInfo.hash`). A component whose data is not an asset gets code -1.

Being told of a change as it happens, instead of asking, would use the delivery direction of the event layer with the object as its subject, which exists for places of a document today and not yet for objects ([TODO](doc_page_impl_TODO.md#event-subscription)); until then the re-render and the refresh request are the two ways.

### The component an object is for

An item made from a block's data records, in its metadata, the component it is data for: `component: { name }`, the tag name of the block ([Items for components](doc_page_impl_asset.md#items-for-components)). The page writes it when it creates an item for a block (**to asset**, an asset-only block from the insert menu), and the panel shows and changes it. It is a record for recovering what was lost, not a rule: when the block is gone, the declaration is what tells an orphan (the data of an Image whose block was deleted) from an object of another purpose, and says what block would read it again. Nothing checks it: a block of another component may read the item (the panel notes the difference), and a component is not held to items that name it.

The name is the one way to identify the component for now. A later form may be more rigorous: the registry id with a version of the component's data format, so that a reader can tell whether old data still fits, or an id of the component independent of the tag names a project registers it under. A further step is a **data contract** shared by several component types (an `Image` and a slot of an `ImageGrid` read the same mapping), declared by the item in place of one component.

### Several blocks, one object

Blocks may share an item: two `Image` blocks showing one picture at two sizes, a table pinned to a version beside the same table reading the head. That several component types share one item's data is the future option of a data contract (above); today sharing is between blocks of one component.

The asset service layer therefore keeps a **usage index**: for every block whose data is a reference, where it is and what it reads ([Usage](doc_page_impl_asset.md#usage)). Where a block is uses the block identity of the page, the document and the line of its marker comment, with the `Anchor` id declared before the block when there is one; that is the place format of the navigation layer ([Places in a document](doc_page_impl_nav.md#places-in-a-document)), so a place is also a link. The index is read from every document when the page starts and follows the documents as they change; it can be behind, since not every change of a document reaches the page when it happens, and a document read again is right. From the index come the backlinks of an item in its asset panel (each block, whether it follows the head or is pinned, a link to it, and a read-again button that confirms it), the use counts in its version table, and the orphans.

### What the page anticipates

The page does not own the file system: documents and asset folders are files, changed by editors, git, and scripts, also while the page is not running, and nothing makes a change of a document and a change of an item one step. So the page expects the two ways a block and its data come apart, and shows them rather than preventing them:

- **a block removed without its item**: the item still declares its component and no block references it, an **orphan**. Deleting a block whose data is an asset asks whether the item goes with it ([deleting a block](doc_page_impl_edit.md#floating-controls)); an item kept then, or left behind by a change outside the page, is listed in the settings panel's asset tab, where its panel opens.
- **an item gone or broken under a block**: the reference names an item, a name, or a version the store does not have (a folder deleted or renamed, a version deleted). The block shows the error in place of the component, as every reference that cannot be resolved does, and the same tab lists these references.

Two rules that could look natural are deliberately **not** modeled:

- no policy on sharing: the page neither forbids several blocks from reading one object nor requires an object to have one block;
- no owner: an object has no host block that owns it, decides for the other blocks, or goes away with it.

Both would be rules the page could only keep while it is the one writing. A block copied by hand, a document restored by git, an object folder copied to another project would break them without the page knowing, and every rule would then need a handling of its violation, which the page cannot do on files it does not control. The declaration and the usage index record what is, and the decisions stay with the person, with the facts in front of them: the delete question names the object and the other blocks that use it.

## Changing its own block

A component may change its own block without an editor session: its data (`dataReplaceRequest { raw }`, [Component awareness](#component-awareness)) or the props of its marker (`blockPropSetRequest { props }`: the named props replace those of the same name, `null` or `''` removes one; a value holding `,`, a line break or `-->` is refused, since it belongs in the data). The edit layer finds the block by its index in edit mode (`source.blockIndex`, given by the edit body) and, **in reading mode**, by the marker line of its block (`source.sourceLine`, which the registry boundary puts in every event of a block), reading the document and building its model first; so a component switches what its block shows the same way while the document is read or edited, wherever the page can write (on the development server), and gets the reason where it cannot. Both requests are of the edit domain and go through its one write path (`operationApply`: the hash of the text, the history, the component states of the lines).

The props are the block's in both data forms: the marker keeps them when the data is an asset reference, so an asset-backed block takes props, and changes them, exactly as an inline one; its data, shared by every block reading the item, is not touched by them. This is the place for a parameter of one block (a title, a view, a filter) over data that several blocks share. The apis `doc/blockDataSet` and `doc/blockPropSet` make the same two changes from the palette or a caller outside the page ([Unified api registry](doc_page_impl_api.md)). The entry component of the frontend objects keeps the mode and the parameters of its item in its data and switches them this way ([Switching what the block shows](doc_page_impl_obj_frontend.md#the-entry-component)).

## A family of components

**Components that are kinds of one thing say where they stand in its hierarchy**, and the page draws the hierarchy as one, never only in their names (`expose.meta.family`, `meta.familyLeaf`; `comp-doc/registry/comp-family.js`). The meeting cards of oa are one:

```text
Meeting                              meta.family     [{ id: meeting, label: Meeting }, { id: instance, label: Instance }]
├── Instance                         meta.familyLeaf { id: zoom, label: Zoom, order: 0 }
│   ├── Zoom  Microsoft Teams  Google Meet  General
└── Reservation
    └── Zoom  Microsoft Teams  Google Meet  General
```

- **`family`** is the path of the family from its root (`[{ id, label, note? }]`), **`familyLeaf`** the component's own place among its siblings (`{ id, label, note?, order? }`: `order`, its place in the menus). Checked at registration: an id of letters, digits, `_` and `-`, a label; a leaf needs a family.
- **The menus gather a family** (`compFamilyGroupList`): in the search of the insert menu and the create panel of a card diagram, the members found stand together under their path (*Meeting › Instance*), each named by its leaf (*Zoom*), at the place of the first of them; the common chips of the insert menu show a family as one chip (*Meeting…*), a click finding its members; the add menu of a weekly timetable keeps them together between rules.
- **A card holding one switches it along its family** (`compFamilySwitchLevelList`): its edit card leads with **Kind**, one choice per level under the root (*Meeting ›* Instance or Reservation; *Meeting › Instance ›* Zoom, Teams, Google Meet, General); one chosen is the component standing there with every other place kept (else the first standing there), the card's data kept as it is (`nodeCompSwitch`): the other component reads it its way.
- **The card says it too**: what a component draws of where it stands is its own (a card of oa: *Meeting › Instance* over its title, the service its mark).

**A tag of before** (`meta.isListed: false`, `meta.tagNow`: the tag that took its place) is drawn wherever a block or a card is written with it, and offered by no menu (the insert menu, the slash menu, the create panel, a timetable's add menu); the edit card of a card holding one says so and gives it its new tag (**Use …**). The two Zoom cards of before (`MeetingZoomInstance`, `MeetingZoomReservation`) are such tags.

## Files a component is given

Some components show files: `Image` one image, `ImageGrid` many, `FileDownload` one file to download, `FileGrid` many (the media components, `built-in/comp-mdx/media/`). Such a component **is given files**, pasted while the pointer is over it or dropped on it, and **never writes one itself**: it asks whoever holds its data to keep the file, then names it in its data by what it is answered.

<!--renderComp=DiagramText-->
```text
component                                   holder of its data
  fileCreateRequest { name, blob, dirPath,     a block of a document: the doc page source service layer
    isLocationCustom, anchorElement }  ──────►   writes it into a folder of the source (DocSourceFileStore)
                                       ◄──────   { code: 0, data: { path: ~docs/image/a.png } }
                                               a card of a card diagram being edited: keeps it with the
                                                 diagram (config.fileKeep), written as an item on Save
                                       ◄──────   { code: 0, data: { path: asset-pending:k3v9q2 } }
  dataReplaceRequest { raw }  (src: path) ──►  the data, or its draft, names the file
```

- **Whether it may take files now** (`media-file.js`, `mediaFileTakeOf`): a holder keeping the files itself says so, `config.fileKeep: { isAvailable, reason }` (a card of a diagram whose host keeps no items: not available, and why); without it, where the document can be written (`config.source`) and the component has its block (`config.blockIndex`) or an editor's draft takes what it reports. A component not taking files offers no paste and no drop.
- **What it names a file by**: what the holder answered. A file of the source by its path; a file kept as an item by `asset:local/{itemId}`, drawn through `config.assetUrlGet` like any path ([Files of a component's data](doc_page_impl_asset.md#files-of-a-components-data)); a dependency of the data either way (`assetDependencyListGet`).
- **A file with no address before it is asked for**: a host whose files cannot be given an address up front (kept in pieces, encrypted, behind an address that expires) answers `config.fileOpenGet(src)` (through `compConfigHost`): a function opening that file, `open({ name })`, or nothing for a file it does not keep. `FileDownload`, and every file of a `FileGrid`, is then a button calling it at a click, with the look of the link; the component fetches nothing itself, as it writes nothing itself. A picture is still drawn from an address (`config.assetUrlGet`), which such a host answers with what it can show at once (a preview).
- **A grid takes them all**: files dropped on `ImageGrid` or `FileGrid` are added to it (the empty slots of a grid of images first), its own slots leaving a drop to it; a paste stays the slot's. The place of a component that takes drops is `MediaDropArea` (a tint while files are over it, what failed said at its bottom left). A dropped file keeps its own name; an image pasted from a page or a screenshot, named `image.png` by the browser, is named by the moment it came.
- **Files where nothing takes them**: a component declares what files it holds, `expose.fileTake: { typeList, isMany, sourceOf(fileList) }` (`typeList` patterns such as `image/*`, none for any; `isMany` a grid; `sourceOf([{ path, name, type, size }])` the data of a new block holding them). Whoever is given files where no component stands chooses a component by it, naming none: the empty canvas of a card diagram makes a card of the closest one ([Files on the canvas](../package/cloud-dev-vis/doc/card-diagram-impl.md#files-on-the-canvas)).
- **In a frame of its own** (a card), a component's margins are not the document's: the card sets `--doc-block-margin-scale: 0`, and a component whose margins only a document needs multiplies them by it (`calc(1.5rem * var(--doc-block-margin-scale, 1))`), as `Image`, `ImageGrid`, `FileDownload` and `FileGrid` do.

## A component holding others

Some components are made of other components: a weekly timetable holds meetings and courses, each a component of its own that also stands alone as a block. Such a component is a **holder**: its data keeps **blocks** of other components whole, each exactly what a block of a document holds, `{ comp, lang, raw, props }` (the tag name, the language of its text, its text, the props of its marker), and it draws each with that component. To whatever is around it (a document, a card of a card diagram) the holder and what it holds are **one thing**: one block, one node.

<!--renderComp=DiagramText-->
```text
holder (TimetableWeek)            data: entryList: [{ comp, lang, raw }, ...]
 ├── draws each held block         RegisteredComp of its component, placement commentBlock
 │     its reports answered        editDraftChange / dataReplaceRequest of a block:
 │                                 the holder's own data with that block changed
 ├── expose.hold                   what it holds, takes, lets go (pure, from its data)
 │     takeCheck reads the block   through the block's component: compDefinitionGet
 │                                 (the timetable reads expose.timeItem: when it is)
 └── config.hold (from a host)     a held block dragged out of it: released there
```

**What it says it does: `expose.hold`.** A standard name of the exposure, checked at registration (`comp-expose.js`), four pure functions of the holder's data (`{ raw, lang, ...props }`, as `dataFields` read it):

| function | answers |
| --- | --- |
| `heldListGet(data)` | `[{ key, block }]`: what it holds, a key stable while its data is |
| `takeCheck(data, block, context)` | why it does not take a block, `''` when it does |
| `take(data, block, context)` | `{ raw, props? }`: its data with the block in it (a timetable not bound to a week binds itself to the week of the first one) |
| `letGo(data, key)` | `{ raw, props?, block }`: its data without the held block of that key, and the block; optional, for a holder that keeps what it takes |

`context` is `{ compDefinitionGet(name), packageConfigGet(name), point? }`. A holder knows what it is given only through the **exposure of the block's component**: the timetable takes a block whose component says when it is (`expose.timeItem` of the oa package, [A card at a time](../package/oa/doc/time.md#a-card-at-a-time)), never a component by name, so a component of another package that exposes the same is taken too. `packageConfigGet` gives it its preferences as it would be drawn (the first day of a week). Whoever asks goes through the accessors, which turn a failure into a refusal that says so: `compHoldTakeReasonGet` (`undefined` for a component that holds nothing), `compHoldTake`, `compHoldLetGo`.

**What it draws.** Each held block through the page's boundary (`RegisteredComp`, placement `commentBlock`), with the block context cut (`DocEditBlockContext` null: a held block is no block of the document), its reports answered by the holder: a change of its data (`editDraftChange`, `dataReplaceRequest`) is the holder's own data with that block changed, reported as the holder reports a change of its own (written into the draft of its session, or at once when it is edited in place). While the holder is edited, a held component offering an edit mode in place (`isInPlace`) is drawn in it, so its values are typed where they stand inside the holder, as on the component alone ([Editability](doc_page_impl_edit.md#editability-everything-a-reader-sees-is-edited-where-it-stands)). The timetable draws an entry as a box of its day and the component in a card floating over the box at a click.

**What a host may give it: `config.hold`.** Moving blocks into a holder and out of it is the business of what the holder stands in, not of the holder. A host that can do it hands the holder, while it is edited, `config.hold`: `dragMove(key, point)` (what letting the held block of that key go at a point of the screen would do: `{ text, isRefused }`; it marks what is there), `release(key, point)` (`{ code, message }`), `dragEnd()`. A card of a card diagram gives it: a card dropped on a holder is taken, a held block dragged out is a card of its own or goes into another holder ([A node holding others](../package/cloud-dev-vis/doc/card-diagram-impl.md#a-node-holding-others)). A document gives none yet ([TODO](doc_page_impl_TODO.md#blocks-into-a-holder-in-a-document)): there a holder adds and removes its blocks itself (the timetable: a click on a free time, an entry's right-click menu).

## The state of the document

A component is told the state of the document it is in by **`config.docState`**, whatever its placement, so it can match what it offers to what the reader is doing:

```text
config.docState
  path              the document (its internal source path; '' outside a document)
  mode              'read' | 'edit' | 'select': the page in edit mode or block selection mode, for a document the
                    page can edit; 'read' otherwise (a built page, a server gone, an inline side-panel item)
  isEditing         mode is 'edit'
  isEditAvailable   the document can enter edit mode (the edit layer is there and the document is a file it writes)
  editReason        why the document is not being edited ('' while it is), for the title of a control left out
  isEditDirect      the host's edit mode is the edit of what it draws, not of a page of many blocks (a portal:
                    true; a document: absent, false). See the convention below
```

It is one object per document (`DocEditStore.docStateServiceGet`), read through getters, so an observer reading it re-renders when the page switches mode and nothing else does; a page without the edit layer hands a fixed reading state. A component drawn by another one, which holds its data and writes it itself, is handed the state of that holder instead (its `configRuntime.docState`): a mode of a frontend object hands a reading state, and a card of a card diagram hands its own while its diagram is edited (edited, writable into the draft) and the page's while it is read (writable into the diagram's block where the page can write) ([A component in a card](../package/cloud-dev-vis/doc/card-diagram-impl.md#a-component-in-a-card)). `isEditAvailable` is then whether the holder can be written now: the dialog of the lines of `Code` offers Edit by it, an MDX block holds its document by it. It is not `config.isEdit`: that one is given only to the block whose edit session is open, and switches the component to its editor ([Component edit mode](doc_page_impl_edit.md#component-edit-mode)); `docState` is the same for every block of the document, open or not.

**The convention.** In reading mode a block reads: it shows its content, and not the controls that change data (an Edit button of its own, a form adding something, a value editable in place); in edit mode it offers them. Where the document is edited but the component cannot write what it shows (a read-only package, a server gone), the controls show greyed, with the reason as their title. What only changes what is shown (a filter, a tab, another mode of a frontend object) is not an edit and works in both. A component holding its own editing state (an edit session of its own inside the block) leaves it when the document leaves edit mode. **Where the host says `isEditDirect`**, the reader's Edit was already meant for what the component shows (a portal drawing one document of an object, its Edit switch in its bar): such a component is in its own edit session exactly while `isEditing`, and offers no switch of its own, so one switch edits. In a document, where edit mode covers every block, a block's own session still waits for its own switch.

`docState` is where more of the document's state goes when components need it: a key added here, not a key of its own in `config`.

## A place the page asks to see

The page can tell a component something, the other way round from `onEvent`: an event delivered at the component's place in the document ([Events delivered to components](doc_page_impl_event.md#events-delivered-to-components)). The one such event today is `placeReveal`: a reader followed a backlink to a reference written in the component's block ([Going to a backlink](doc_page_impl_nav_backlink.md#going-to-a-backlink)), and the page is about to look for that link in the rendered body and mark it. A component that always shows all of its content has nothing to do. A component that holds some of its content out of sight, folded, in a tab or a view, behind a switch, should reveal the part holding the reference first:

```jsx
import { useDocEventSubscribe } from '.../comp-doc/registry/use-doc-event.js';

useDocEventSubscribe(config, 'placeReveal', (data) => {
  // data.target: the reference as written in the document (a.md#Setup, ./x.png, ...)
  // data.sourceLine, data.blockLine: where; data.subject: { sourcePath, blockLine, type }
  const view = views.find((view) => view.raw.includes(data.target));
  if (!view) return undefined;      // not in this component: say nothing
  viewSelect(view.id);              // reveal
  return { code: 0 };               // taken
});
```

The rules of such a handler:

- **Find the reference by its text.** The data of the component holds the target as it was written; the target is what the page looks for in the DOM too (`data-doc-link-target`), so the two agree. A component rendering nested Markdown through `MdxRenderer` needs nothing for the link itself.
- **Reveal, nothing more.** Show the part; do not scroll, select, or enter edit mode. The page aligns the paragraph and marks the link once it is laid out, and waits for it while the component re-renders.
- **Answer honestly.** `{ code: 0 }` when the component showed something, `undefined` when the reference is not its; the page goes on either way, so a component that ignores the event is not broken, only its hidden references are reached by their nearest heading instead.
- **Forward to what is inside.** A component that renders other registered components (a `SwitchView` rendering a view, an index rendering a nested component) is the one subscribed at the block; the inner ones have no block of their own. It reveals what it can and may pass the event on by its own means.
- **Keep the subscription at the boundary.** `config.eventSubscribe` comes from `RegisteredComp`; a component rendered without the boundary (a preview, a test) has none, and the hook does nothing then.

`BlockQA` unfolds the item whose question or answer holds the target; `SwitchView` selects the view whose data holds it. `BlockSimple` and `Block` show everything and subscribe to nothing.

## Undo and redo

A component takes part in undo and redo by where its changes go, never by calling the history or binding the page's keys ([A component and the history](doc_page_impl_edit_history.md#a-component-and-the-history)):

- **Changes written to its block** (`dataReplaceRequest`, `blockPropSetRequest`, a draft its session saves) are entries of the history of the document by the write itself; nothing is needed.
- **Steps of a draft while it is edited** (a canvas, a sheet) are the editor's own, for the session, with the keys taken while it has the focus; the save is one entry of the document. The card diagrams are the reference.
- **Changes kept outside the document** (its state, asset items, its own api) are undone from the page only if the component answers the events delivered to its block, `historyUndo` and `historyRedo` (`useDocEventSubscribe`, as for `placeReveal` above): `{ code: 0 }` when it took a step of its own back, `undefined` when it has none, and the document is asked. `DemoCounter` of the example doc page does.

## Text blocks and edit mode

The headings, paragraphs, and lists of the document body are rendered by explicit components in `comp-mdx/text/` (`headingTagCreate`, `ParagraphTag`, `listTagCreate`, mapped onto `h1`–`h6`, `p`, `ul`/`ol`/`li` by `buildMdxComps`), so these blocks have a home beside their default editors `HeadingEdit`, `ParagraphEdit`, `ListEdit`, and the fallback `BlockSourceEdit`; these editors are the built-in `source` edit mode of every block. A component with an editor of its own exposes it as an edit mode (`expose.editModeList`, [above](#view-modes-and-edit-modes)), exposes a `sourceDefaultCreate` for the insert menu ([Default source](#default-source)), and branches on `config.isEdit` (and on `config.edit.modeId` when it has several modes) to its `XxxEdit.jsx`. The edit contract, the naming rule, and the sharing of render code between `Xxx` and `XxxEdit` are specified in [In-place editing](doc_page_impl_edit.md#component-edit-mode); `Image` (mode `fields`) and `ImageGrid` (mode `images`) are the demonstrations in this folder.

An editor, built-in or custom, in whichever of its modes, must not move the page when it appears, nor when the author switches it to another mode ([every edit mode enters without moving the page](#view-modes-and-edit-modes), [the no-jitter rule](doc_page_impl_edit.md#in-place-editing-and-the-no-jitter-rule)). The edit layer locks the wrapper of the block being edited to the height and margins the block had in view mode and lets the editor's content extend over the next block when it needs more room; for that to work, an editor keeps to these rules:

- **One in-flow root, the one the block renders as.** The editor renders the same render component (or the same element) the reading page renders, with the editable values in it, and nothing else in the flow. Everything that exists only for editing goes into `EditFloatingPanel`.
- **The wrapper owns the geometry.** The editor does not set a height, a min-height, or outer margins on its root to fit its content; the wrapper carries the margins and the height of the view mode. Inner spacing (padding, the margins between children) stays as in view mode.
- **The root paints a background.** The layer gives the root the page background so that, where it extends over the next block, it covers it; a root with a background of its own (a card, a code surface) keeps it, and a root that is transparent by design must not rely on seeing through to the page.
- **No layout from editing state.** Showing a field, a message, or an action in response to the author must not change the height of the root; it floats, or it replaces a value in place (`EditValueInline` keeps the exact box of the text it replaces).
- **The lines keep their rhythm (highly recommended).** Inside the block nothing should jump either: where the editor shows the same lines as the view (source text of a paragraph or a list, a caption, a cell), each line stays at the height it had in view mode. The view must not make a line taller than the line height (an inline element with a smaller font and the inherited line height does: inline code is marked `doc-code-inline` and set to `line-height: 1`), and gaps that the rendering puts between lines (between list items) are given to the matching source lines (`EditSourceSurface` in line mode, as `ListEdit` uses it). The details are rule 5 of [the no-jitter rule](doc_page_impl_edit.md#in-place-editing-and-the-no-jitter-rule).

A component block that benefits from more room (a spreadsheet, a wide table, a diagram) can also be opened in the page's block popup and edited there: the component renders both modes inside `BlockPopupSurface`, puts its margins on the surface's outer box instead of its own root, and fills the dialog when told `isInPopup` ([Block popup](doc_page_impl_popup.md#opting-in)). `ExcelUniver`, `StockTable`, `DiagramER` and `DiagramDataverseEntity` do. What such a **block-like component** must do beyond that (view mode that writes nothing and keeps the wheel inside the box, an edit mode that enters without moving the page, the selection and edit-card patterns of a canvas) is collected in [Block-like MDX components](doc_page_impl_mdx_comp_block.md), to be read before implementing one.

`ImageEdit` and `ImageGridEdit` (`comp-mdx/media/image/image/`, `comp-mdx/media/image/image-grid/`) and `StockTableEdit` (`example_doc/.doc-page/comp-mdx/`) follow these rules and are the references for a new component editor. `ImageGridEdit` shows an editor whose in-flow root holds other components: every slot is an `Image` bound to the editor's draft (`onSourcePaste`), so a paste changes the draft and not the document, and the slot's remove button floats inside the slot.

## ExcelUniver

`ExcelUniver` (`comp-mdx/media/excel-univer/`) shows an Excel-style workbook drawn by [Univer](https://univer.ai) (`@univerjs/presets` with the sheets-core preset). It is the asset-only component of the package: its data is the workbook snapshot of Univer (`IWorkbookData`, as `workbook.save()` returns it) in JSON, kept as an asset item, and its block is always a reference. The component declares `isAssetOnly`, `isAssetAware`, `isEditSourceAccepted: false` (a workbook is not edited as JSON by hand), `isEditEnterButtonOnly` (a click on the sheet selects cells; only the Edit button opens the editor) and `assetSaveMode: 'inPlace'` (an edit rewrites the head; the store keeps the previous files as `.bak`), and one edit mode, `sheet`. It is allowed in the placement `commentBlock` only.

**Loading.** Univer is large and only some documents use it, so the package does not import it: the host passes `config.compConfigHost.univerLoad`, a function returning the module of `frontend/src/univer-load.js` (`createUniver`, the preset, the locale, `CommandType`, the engine version `univerVersion`, and its css). The demo loads it with a dynamic `import()`, so it is a chunk of its own, fetched by the first sheet on a page and shared by the rest. Without `univerLoad` the block shows a message. The Univer packages are dependencies of the host (the project whose `node_modules` the loader resolves from), not of the document package.

**An instance and its retirement.** `ExcelUniverSheet` mounts one Univer instance per workbook text and mode, into a mount element of its own that it creates inside its box; React renders nothing inside the mount element. A new text or mode retires the instance: its listeners are disposed and its mount element is removed from the page at once, so the next instance never shares a container with it, and the instance itself is disposed after the commit that retired it. Univer unmounts its own React root when disposed, and doing that inside a React commit (an effect cleanup) makes React warn about unmounting a root while rendering. Each instance is disposed through its own closure, so quick changes never dispose the instance that replaced it. A change of the height (the block popup) does not remount it.

**Data and metadata.** What the component reads and writes:

```text
asset version  {versionId}.json            the workbook (IWorkbookData)
               {versionId}.metadata.yaml   engine: univer
                                           engineVersion: 1.1.0      Univer that last wrote it
                                           view: { sheetId, range,   what view mode shows;
                                                   isReadOnlyWarningShown }
                                                                     no sheetId: the first sheet,
                                                                     no range: the whole sheet,
                                                                     isReadOnlyWarningShown: see view mode
```

The metadata reaches the component as `config.assetInfo.versionMetadata` ([Version metadata](doc_page_impl_asset.md#version-metadata)). The range is A1 notation (`A1:F6`, or one cell); it is stored as written by the edit panel and parsed when rendered, so an invalid one shows a message rather than a wrong sheet.

**View mode.** The sheet is shown without header, toolbar, formula bar, sheet tabs (footer) and context menu. The component builds a copy of the workbook for display (`excelUniverViewWorkbookBuild`): the view sheet first in the order, its scroll at the top left, and every row and column outside the range hidden; the block's height is the height of the visible rows (all used rows, within limits, for a whole sheet), so the page reserves the right room and a range shows without inner scrolling. The workbook is made read-only by Univer's permission (`setReadOnly`, Univer's viewer mode, which also denies copying, so the point `WorkbookCopy` is allowed again), and in addition every command that would change it is canceled before it runs (`BeforeCommandExecute`: a mutation that is not formula bookkeeping), so selection, copying (Ctrl/⌘ + C, which Univer handles itself, the selected cells as tab-separated text and as a table) and scrolling work while no value or style can change. Univer takes its keys through a hidden input it focuses on a click; when the page renders the block anew (entering the document's edit mode) the input may lie outside the sheet and lose the focus as Univer moves it back on the first click, so `ExcelUniverSheet` gives the focus back to it after a click that left none, in view and edit mode alike. An attempt to change the sheet (a double click on a cell) does nothing: Univer's dialog saying the sheet cannot be edited is turned off (`setPermissionDialogVisible(false)`), unless the version's metadata asks for it with `view.isReadOnlyWarningShown: true`. A save from the editor keeps that key, and any other key of `view` it does not set.

**Edit mode `sheet`.** `ExcelUniverEdit` renders the full Univer UI in the block (at least `EDIT_HEIGHT_MIN` high) on the head data, and an `EditFloatingPanel` for the view range: a range field (`EditValueInline`, empty meaning the whole sheet) on the active sheet, **Use selection** (the active range of Univer) and **Whole sheet**. Every change of the workbook (a mutation, coalesced) and of the range is reported as `editDraftChange` with `{ raw, versionMetadata }`; the edit layer saves both into the item when the session ends ([Asset-only components](doc_page_impl_edit.md#asset-only-components)), writing `engineVersion` of the running Univer. Univer handles Escape and Ctrl/⌘ + Enter itself (the cell editor), so the editor keeps them from reaching the block; the panel's **Save** and **Cancel** end the session. Univer's menus and dialogs are portaled into `document.body`, outside the block; while the editor is open it marks the nodes Univer adds there as edit popups (`EDIT_POPUP_CLASS`), so a click in them is not a click outside the block. Univer keeps the text of an open cell editor out of the workbook until the cell is closed, so the editor registers a step that every save awaits (`config.edit.submitPrepareSet`, [completing the draft](doc_page_impl_edit.md#the-editor-contract)): an open cell is closed with its value (`endEditingAsync(true)`), the workbook is saved and reported, and only then is the draft written; a value Univer refuses keeps the session open with a message.

**Popup.** Both modes render inside `BlockPopupSurface` ([Block popup](doc_page_impl_popup.md)): the sheet opens in a dialog, maximizes, and switches between View and Edit there, with the view-range panel and Save / Cancel in the dialog's header. The same engine instance moves into the dialog and back, so the selection and an unsaved draft stay. The outer box of the block (`.doc-mdx-excel-univer-shell`) carries the block's margins and the sheet's own box has none, so the sheet sits flush in the dialog and the geometry lock of an edit session measures the block from the outer box; in the dialog the sheet fills it (height `100%`).

**State.** What the component keeps beyond the workbook lives in its state object of the [component state service layer](doc_page_impl_mdx_comp_state.md), keyed by the asset item, so it outlives the engine instance and is shared by every block reading the item: `engine`, the active sheet and the selected cells, reported by the engine's events in both modes and restored by the next instance (after another document, a switch between View and Edit, a new version of the data); and `draft`, the editor's draft store while a session is open on the item, which a second block reading the same item renders as it is edited, workbook and view range alike ([Drafts and sharing](doc_page_impl_mdx_comp_state.md#drafts-and-sharing)). The editor puts the draft there when it mounts and takes it out when it unmounts, which is when the session has ended; what is saved still goes into the asset item.

```text
ExcelUniver.jsx           the popup surface; routes to ExcelUniverView (view) or ExcelUniverEdit (config.isEdit)
ExcelUniverSheet.jsx      one Univer instance on a workbook text, in its own mount element; view guard or
                          change reports; the selection restored and reported; retirement outside the commit
ExcelUniverEdit.jsx       the sheet editor and the view-range panel; the draft put into the block's state
ExcelUniverEditStore.js   the draft: workbook text, view, metadata to save
ExcelUniverData.js        parsing, ranges, metadata, the view workbook and its height (pure)
excel-univer-expose.js    meta, icon, edit mode, the default workbook
```

The usage is shown in `example_doc/mdx-usage/comp-excel-univer.md`.

## File tree annotations

A `FileTree` can draw annotations above its rows. The first annotation type is a right-angled arrow from one or more source nodes to one or more destination nodes, with optional text beside it:

```text
main.js     ●──╮
               │ reads at startup
config.yaml ◀──╯
```

```yaml
tree:
  - name: src/
    children:
      - name: main.js
        id: entry            # optional, a short stable name for references
  - name: config.yaml
annotationStyle:             # optional, shared style per annotation type
  arrow: { color: "#2563eb" }
annotations:
  - type: arrow              # default; the type decides the remaining keys
    from: entry              # one reference or a list
    to: [config.yaml]
    text: reads at startup
    lane: 0                  # optional; same lane = same vertical track
    style: { lineStyle: dashed }   # optional, overrides annotationStyle.arrow
```

A node reference is a node `id`; when no node has that id, it is read as a name path such as `src/main.js`, ignoring the trailing `/` of folder names. An endpoint can also be written as `{ node: entry }`, which leaves room for per-endpoint options. Every annotation has its own lane by default, in list order; annotations sharing a `lane` share one vertical track, and the author keeps them from overlapping.

Arrow style keys, all lengths in px: `color`, `textColor`, `lineWidth`, `lineStyle` (`solid` / `dashed` / `dotted`), `lineStyleCollapsed`, `cornerRadius`, `headShape` (`triangle` / `open` / `none`), `headSize`, `tailShape` (`dot` / `none`), `gap` (name to arrow end), `laneSpacing`, `textGap`, `textMaxWidth`. Defaults use the muted theme color, so arrows look like part of the tree.

**Layout.** The tree grid has three columns: name, gutter, description. The gutter is empty unless annotations exist; its width is the sum of lane widths, and a lane is as wide as its trunk spacing plus its widest text. Each endpoint gets a horizontal branch from the end of its name to the trunk of its lane; the text sits to the right of the trunk, centered on it. The gutter width depends only on text sizes, never on row positions, so the layout cannot oscillate.

**Collapsed folders.** An endpoint hidden in a collapsed folder is drawn at the outermost collapsed ancestor row, with the collapsed line style and a hollow marker, meaning "somewhere inside". Endpoints landing on the same row with the same role merge. When one row is both source and destination, the two branches move slightly apart, so an arrow whose ends all collapse into one folder becomes a small loop on that row; its text is hidden there, because it would cover the branches of other arrows on that row. The overlay reads open state from `FileTreeStore`, the same source the rows render from, so the arrows always match the displayed tree. While a folder is opening, endpoints stay inside the growing children clip instead of pointing at rows that are not visible yet.

**Responsibilities.**

```text
FileTreeStore          parses data; keeps annotations / annotationStyle as authored
FileTreeOverlayStore   annotation type registry, reference resolution, visible-row mapping,
                       measured geometry (source of truth), lanes, gutter width, shapes
FileTreeOverlayArrow.js  arrow type: grammar normalization, style defaults, geometry (pure)
FileTreeOverlay.jsx    measures the tree, renders shapes, labels, and warnings
FileTree               reserves the gutter, marks rows / names / clips with data attributes
```

`FileTreeOverlay` is a zero-size layer at the content origin of the tree, so it scrolls with the rows. Its SVG has a real size, the name column plus the gutter down to the last row, with a `viewBox` of the same size; the size comes from row geometry, never from the scroll size, so the drawing cannot enlarge the tree it measures. Measured positions are converted from on-screen px to css px by the on-screen scale of the tree, so CSS `zoom` or a scale transform on an ancestor does not shift the arrows away from the rows. A `ResizeObserver` watches the tree, every row, every children clip, and every label; any size change (container resize, font load, folder animation, data change) schedules one measurement per animation frame. The store ignores a measurement that is equal to the current one, then recomputes the shapes.

A new annotation type adds a `{ normalize, laneWidthGet, layout }` entry to `overlayTypeById` in `FileTreeOverlayStore.js` and a renderer to `shapeRenderByType` in `FileTreeOverlay.jsx`. Problems such as an unknown type, an unknown style key, or an unresolved reference are listed below the tree; every valid annotation still renders.
