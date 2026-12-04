<!-- Design of the config system. Parent document: doc_page_impl.md -->

# Config System: Design

The config system decides how the doc page behaves, for example whether tags appear next to the path bar. It has three parts:

- **Config layers**: page-wide values, stacked in a fixed order ([Config layers](#config-layers)). The page has four kinds: the **default** layer, which comes with the doc page package (`config.yaml` `configDefault`) and is never changed from the page; the **doc page** layers, one per doc page of the workspace, declared by each doc page itself (its entry file and the files it reaches), of which only the **main doc page's** is applied; the **workspace** layer, declared by the workspace file of the deployment; and the **client** layer, kept in the reader's browser.
- **Document config**: for some keys, a single document can have its own value. That value is resolved from several places in a fixed order: the default, main doc page and workspace layers, source rules, side-panel items, the document's frontmatter, then the client layer.

**This system is about the page and the workspace of doc pages.** What an app built on react-doc does (whether it shows its example data, the defaults of what it makes) is the app's own config: config layers kept as a frontend object of the package `app-config`, stacked by partition and order, which an app reads with its own backend ([Desktop apps on react-doc](doc_page_impl_desktop.md#the-config), `package/app-config/doc/README.md`). The two never share a key.

The keys of the page are declared in code. A registered component may declare keys of its own, which go through the same levels under a `compConfig` mapping, kept visibly apart from the page keys ([Component-level config](#component-level-config)); a package may declare its preferences once for all its components, under a `packageConfig` mapping ([Package-level config](#package-level-config)); and a value at any level may use a variable ([Variables](#variables)). All parts use the same lists of known keys, and renderers read them through one config service. For the overall architecture, refer to [Document Page: Design](doc_page_impl.md).

```text
key definitions (code)          which keys exist, their values, default, scope
component definitions (code)    the keys a component declares for itself (compDefine expose.meta.configDefineList),
                                and the preferences of its package it carries (expose.meta.configPackage)
layer definitions (code)        which config layers exist, how each is stored, where it sits in the stack
        │
default layer:    config.yaml configDefault (+ built-in defaults)   the package's values, read only
doc page layers:  "config" of each doc page's entry and the files it reaches   one layer per doc page of the
        │           workspace; the main doc page's (the first root doc page) applied, the others shown only
workspace layer:  "config" of the workspace file                  the deployment's values, over the main doc page's
        │        (each value: { Key, compConfig: { Comp: { Key } }, packageConfig: { pkg: { Key } } }, ${name} variables)
        │  document-level keys only, later wins:
        ├── source.yaml       rules that collected the document
        ├── side-panel.yaml   items that bind the document, or a folder above it
        └── frontmatter       "config" of the document itself
        │
client layer:     this browser's storage   overrides any key, page or document
        ▼
DocConfigStore  ──►  config service  ──►  renderers (side-panel items, path bar, links, ...)
                                     ──►  RegisteredComp: config.compConfig of every component,
                                          config.packageConfig of one carrying its package's group
        ▲
settings panel  ──►  one tab per layer, showing what the layer declares (tabs Config / Component)
                     doc page, workspace: a value written into its declaration in place (development server)
                     client:   keys added, removed, cleared
```

This is separate from the rest of `config.yaml`, such as `docEntry`, `asset`, `service`, `tag`, and `compRegistry`. Those describe what the page contains and where it lives. The config system describes how features behave.

## Core concepts

- **Key definition**: declares that a key exists: its value type, its default, its scope, a description for the settings panel, and whether the reader may change it. Definitions live in code; values live in YAML (or the browser). This mirrors the component registry, where code decides what exists and config decides what is used.
- **Scope**: `page` keys have one value for the whole page and are read from the config layers only. `doc` keys can additionally be set for single documents.
- **Declaration**: one mapping of config keys written in one place: `configDefault` of `config.yaml`, one `config` mapping of a doc page file or of the workspace file, a source rule, a side-panel node, a frontmatter, the browser's entry. A declaration says only the keys it wants; a key it leaves out keeps the value of the levels below.
- **Level**: one place where a value can be declared. The levels are the layers below the document levels (default, the main doc page, workspace), source, side panel, document, and the layers above them (client). Some features add an inline level of their own, such as a link title marker.
- **Layer**: a page-wide level made of one or more declarations, stacked in order. A layer is defined by its id, its storage, and whether it sits below or above the document levels; the layers form a list, and nothing in the config module knows the current ones by name ([Config layers](#config-layers)). A definition may stand for one layer per doc page of the workspace, and a layer may be **shown without being applied**: a doc page's layer other than the main doc page's.
- **The main doc page**: the first root doc page of the workspace (the first of `docPageList` of the workspace file, or the one doc page of a virtual workspace). It is the doc page whose config takes part in the resolution; the page values (`siteTitle`, `homeDoc`) and the local paths typed in the page are its as well.
- **Config service**: the query object renderers use. They never read `configDefault`, the doc page declarations, source rules, side-panel nodes, or frontmatter themselves.

## Naming keys

Keys are PascalCase. Keys that belong to the same feature start with the same prefix, so they sort together and a reader can see which keys work together:

```text
TagsDisplayAtMainPanel...       tags next to the path bar of the main panel
TagsDisplayAtSidePanelItem...   tags on side-panel item labels
TagsDisplayAtLink...            tags beside document links
TagsOverviewPopup...            popup listing the assets of one tag
List...                         the measures of the lists of a document
CodeBlock...                    how the fenced code blocks of a document are drawn
Portal...                       which portal the page opens, its switcher, the order of the portals
```

After the prefix comes what the key controls:

- A switch that turns a feature on or off ends with `IsOn`, for example `TagsDisplayAtLinkIsOn`. Do not use `isXxxEnabled`.
- A list ends with `List`, for example `TagsDisplayAtSidePanelItemsList`.
- Other values are named after the property, for example `TagsDisplayAtLinkPosition`.

A new feature picks one prefix and uses it for all of its keys.

## Config layers

A layer is a page-wide level: a stack of declarations, each a mapping of config keys, with one storage that says where the declarations are kept and how the page writes them. The layers are themselves a stack, defined in one list (`configLayerDefineList` in `lib/doc-config-define.js`); the order of the list is the order of the stack, and each definition says where the layer is stored and whether it sits below or above the document levels:

```js
{ id: 'default',   label: 'Default',   storage: 'package',   isAboveDocLevels: false, isEveryKeyDeclared: true, description: '...' }
{ id: 'docPage',   label: 'Doc page',  storage: 'docEntry',  isAboveDocLevels: false, isPerDocPage: true,      description: '...' }
{ id: 'workspace', label: 'Workspace', storage: 'workspace', isAboveDocLevels: false, description: '...' }
{ id: 'client',    label: 'Client',    storage: 'browser',   isAboveDocLevels: true,  description: '...' }
```

```text
                who declares                     where                                   written from the page
default         the doc page package             config.yaml configDefault (+ code)     never
docPage:{alias} each doc page of the workspace   "config" of its entry and files        a declared value, in place (development server)
                  (the main doc page's applied, the others shown)
workspace       the deployment                   "config" of the workspace file         a declared value, in place (development server)
  ── document levels: source rules, side-panel nodes, frontmatter ──
client          the reader                       this browser's localStorage            any key: add, change, remove, clear
```

The order of the stack follows one rule, **the container decides over what it contains**: the workspace, which names the doc pages it deploys, decides over the main doc page; the main doc page, which includes other doc pages, decides over them (so completely that their config is not applied at all, [The doc page layers](#the-doc-page-layers)); the reader, who sits over the whole page, decides over everything. The default layer is the ground the rest refines. The same rule orders the keyboard maps ([Keyboard maps](doc_page_impl_api_hotkey.md#where-the-maps-are)) and the page values (`siteTitle` of `config.yaml`, else the workspace's, else the main doc page's).

Three ideas shape every layer:

- **Layers are open-ended.** Nothing but the list knows which layers exist. The config model takes the layers as a list and applies the ones below the document levels before the source rules and the ones above after the frontmatter (`configModelBuild({ layerList })`), the store builds one layer object per definition (`configLayerCreate`, `store/doc-config-layer.ts`), and the settings panel shows one tab per layer. Another layer, say a team layer kept on a server between the workspace and the documents, is one more definition at its place in the list and one more storage class behind the same `ConfigLayer` surface: its declarations (`declarationList`), its merged values (`config`, `compConfig`), whether it is applied (`isParticipating`) and what it is in this workspace (`note`), whether it can be written now and why not (`isWritable`, `disabledReason`), whether it takes new keys (`isKeyAddable`), whether its declarations are worth showing one by one (`isDeclarationViewOffered`), whether it can be cleared at once (`isClearable`), the state of its last write (`request`), and the writes (`valueSet`, `compValueSet`, `declarationValueSet`, `declarationCompValueSet`, `valueRemove`, `compValueRemove`, `clear`, each answering `{ code, message }`). A yaml layer keys its component values by tag name, a layer the page keeps itself by component id (`isCompKeyedById`); the model treats both alike.
- **A definition may stand for several layers.** A definition with `isPerDocPage` is expanded for the workspace (`configLayerDefineListExpand`): one layer per doc page, named by the doc page's alias (id `docPage:{alias}`, the main doc page first, then the others in the order the workspace loaded them), so the list of layers follows the workspace (a doc page mounted from the settings panel gets its tab) while the definitions stay a fixed list. `DocConfigStore.layerList` is derived from the definitions and the workspace, and keeps the layer objects by id across changes, so a pending write survives a reload of the configuration.
- **A layer shows what it declares.** A layer is not a full set of keys with a value for each: it holds the keys someone chose to set there, and the settings panel lists exactly those, with where each is written. The value a key has in the end is the business of the stack, shown on its own tab (Result). Only the default layer lists every key, because it does declare every key: the built-in defaults of the definitions are part of it. A layer that is shown without being applied (a doc page's other than the main one) lists what it declares like any other, and its head says why it is not applied.

### The default layer

`configDefault` in `config.yaml` is the default config the doc page package provides: values for the keys of the page, over the defaults of their definitions in code, and component keys under its `compConfig`. Like every entry of `config.yaml`, it can be overridden locally in `config.0.yaml`. The page shows it but never writes it: its items in the settings panel are greyed out, with the reason as tooltip. A value meant for one doc page belongs to the doc page layer instead, so the same package serves several doc pages.

```yaml
configDefault:
  TagsDisplayAtMainPanelIsOn: true
  TagsDisplayAtSidePanelItemIsOn: true
  TagsDisplayAtLinkIsOn: false
  TagsDisplayAtLinkPosition: after
  TagsOverviewPopupIsOn: true
  EditInsertRankByEntry:        # a stringMap: later levels add to it entry by entry
    text:paragraph: c
    text:heading: e
  compConfig:
    Image:
      PasteReplaceConfirmIsOn: true
```

The former names `globalConfig` and a top-level `compConfig` are refused with a message naming `configDefault`.

Built-in keys:

| Key | Scope | Default | Meaning |
| --- | --- | --- | --- |
| `TagsDisplayAtMainPanelIsOn` | doc | `true` | Show the tags of the current page next to the path bar. |
| `TagsDisplayAtSidePanelItemIsOn` | page | `true` | Show tags on side-panel item labels. |
| `TagsDisplayAtSidePanelItemsList` | page | all tags | Tag ids shown on side-panel items. Other tags are still attached and shown elsewhere. |
| `TagsDisplayAtLinkIsOn` | doc | `false` | Show the target's tags beside document links in a document. |
| `FontMonoFamily` | doc | not set | The font of code and of source being edited in the document, a css `font-family` over `--font-mono` of the page. A source rule sets it for the documents of one doc page, for example a fallback for their language. |
| `ListItemGap` | doc | `4` | The space between two lines of a list, in px: between two items, and between an item and the items under it. One value for all of them, so a line stands as far from the line above it at every level. |
| `ListMarkerGap` | doc | `5` | The space between the bullet or number of a list item and the start of its text, in px. |
| `CodeBlockView` | doc | `card` | The view of a fenced code block that names none in the info of its fence: `card`, a card with its own background, `plain`, a thin frame around lines that stand like plain text, or `icon`, a tile whose lines open in a dialog. |
| `CodeBlockViewAsListItem` | doc | `plain` | The view of a fenced code block that is a list item (the whole text of the item, as Shift + Enter in an item writes it) and names none. |
| `CodeBlockViewInListItem` | doc | `plain` | The view of a fenced code block in the text of a list item among other things (under its text, between its lines, beside other blocks) that names none. |
| `CodeBlockLineNumbers` | doc | `false` | Line numbers on the code blocks of a document that say nothing of them (the card and the plain views; a block in a list item has none): [Line numbers](doc_page_impl_mdx_code.md#line-numbers). |
| `CodeBlockLineNumbersInCard` | doc | `true` | Line numbers on a code block that a card of a diagram holds and that says nothing of them (the card and the plain views). |
| `CodeBlockIconAlign` | doc | `bottom` | Where the tile of a code block in the icon view stands in the line of text it is in: `bottom`, its bottom edge on the bottom edge of the line, or `top`, its top edge at the top of the line ([The icon view](doc_page_impl_mdx_code.md#the-icon-view)). |
| `TagsDisplayAtLinkPosition` | doc | `after` | `before` or `after` the link text. |
| `TagsOverviewPopupIsOn` | page | `true` | Clicking a tag opens the tag overview popup. |
| `TagsOverviewPopupAtSidePanelItemIsOn` | page | `false` | The popup also opens from a tag on a side-panel item. Off, a click there is a plain navigation gesture. |
| `EditBlockEnterMode` | page | `click` | `click`: a block enters edit mode by clicking it (the caret at the clicked text) as well as through the Edit button of its toolbar; `button`: through the Edit button only. Development server only. |
| `EditInsertRankByEntry` | doc | the basic blocks, in `config.yaml` | The [ranks](#ranks) of the entries of the insert menu, by entry id (`text:paragraph`, `component:{tag name}`, `service:{component id}`): a ranked entry is listed before every unranked one, in its row and in the results of a search. A `stringMap`, merged entry by entry; `null` takes a rank away. |

The keys of the portals (`PortalDefault`, `PortalSwitcherIsOn`, `PortalSearchCountMin`, `PortalHiddenList`, `PortalRankById`: which portal the page opens, the switcher, the order) are listed with them: [Portals](doc_page_impl_portal.md#config). Which portals exist is never config: the objects declare them.

How the tag features behave is described in [Tag system](doc_page_impl_tag.md#where-tags-are-displayed), the edit keys in [MDX document in-place editing](doc_page_impl_edit.md#availability-and-mode) and [The order of the insert menu](doc_page_impl_edit.md#the-order-of-the-insert-menu), the measures of a list in [The spacing of a list](doc_page_impl_mdx_li.md#the-spacing-of-a-list), the views of a code block in [Fenced code blocks](doc_page_impl_mdx_code.md#which-view-a-block-gets).

A doc-scope key that is a measure of the document's look reaches the stylesheet as a css variable: `DocsShell` reads the value for the document shown (`configStore.valueDocGet`) and sets the variable on the root element, and the rules read it with the default of the default layer as fallback. `FontMonoFamily` sets `--font-mono`, `ListItemGap` and `ListMarkerGap` set `--doc-list-item-gap` and `--doc-list-marker-gap`. So a value changed in the settings panel, by a source rule or in the frontmatter of one document shows at once, without a compile.

### The doc page layers

A doc page declares its own config in the `config` section of its entry file, and of any document yaml file the entry reaches. The section takes three forms, and a list may mix them, so the config can be declared in one place, in several places, or in files of its own:

```yaml
# .doc-page/entry.yaml
config:
  - file: ./config.yaml               # a config file, read here
  - TagsDisplayAtLinkPosition: after  # a declaration written in place
  # or, alone:  config: { TagsDisplayAtLinkIsOn: true }   /   config: { file: ./config.yaml }

# .doc-page/config.yaml: a config file holds "config" (the same forms, paths
# relative to it) and "variable"
variable:
  dirImage: ~guide/image
config:
  TagsDisplayAtLinkPosition: before
  compConfig:
    Image:
      FileStoreDir: ${dirImage}
```

Every mapping of keys is one **declaration**, named by its file and its yaml address (`entry.yaml › config.1`). The loader (`plugin/doc-entry.ts`) records them while it reads the files, each with the alias of the doc page it belongs to, and the page keeps **one layer per doc page of the workspace**, named by the doc page's alias, holding that doc page's declarations in the order read (the entry's `config`, a config file where it is named, then the `config` of the files its side panels reach), the last valid one winning key by key (a `stringMap` takes them all, merged entry by entry: `configDeclaredListMerge`):

```text
the doc page layers of a workspace (workspace.yaml: example, second; example includes sub):
  docPage:example   the main doc page (the first root doc page)     applied
  docPage:sub       included by example                             shown, not applied
  docPage:second    a root doc page after the main one              shown, not applied
-> only the main doc page's config takes part in the resolution; the workspace layer sits over it
```

The rule is deliberate: a doc page's config describes how *that doc page* wants the page to behave when it is the page, and a doc page included by another, or listed after the first, is content of someone else's page. Its declarations still travel with it (it is served alone by naming its folder first, and then they apply), and the settings panel shows them on its own tab, so a reader sees what the doc page would set and the author edits it in place, but nothing of them reaches the resolution. Whatever the deployment wants for the whole page is said once, in the workspace layer, not in the doc pages it assembles.

`configDoc.docEntry.configDeclarationList` carries every doc page's declarations to the page as written, variables not expanded, each with its `docPageAlias`; the store splits them by doc page (`ConfigLayerDeclared`, storage `docEntry`). A `variable` mapping of a config file adds to the variables of `config.yaml`, winning over them (the variables of every doc page are read, the main doc page's last, the workspace's over all).

The settings panel shows the layer merged, for display: each key with the declaration its value comes from. Values are edited in the layer's **edit mode**, which shows the declarations themselves instead, side by side:

```text
key                          1 config.yaml › config   2 entry.yaml › config.1   3 ...
TagsDisplayAtLinkPosition    before                   ▌after                    —
TagsOverviewPopup...IsOn     ▌true                    —                         —
                             columns in stack order; ▌ the value the layer takes (the last valid one); — not declared
```

Every declared cell is edited in place, so when two declarations set the same key either one can be changed, and the layer still takes the value the stack order decides; the panel never guesses which declaration a change of the merged value belongs to. Component keys are shown the same way, a group of rows per component. Editing needs an environment that offers it ([the environment](doc_page_impl.md#the-environment)): on the development server a value is written in place. The write follows the rules of every yaml write of the page ([YAML utilities](doc_page_impl_yaml_utils.md)): the edit api rewrites the one value (`POST config/value` with the file, the key path inside the declaration, and the value the page displayed as base), the rest of the file, its comments and order stay, the previous file is kept beside it as `{file}.bak`, and the new configuration comes back as data; until it does the layer shows the value it just wrote. Only a key the declaration already holds can be written. A built page has no edit api, so the layer is shown but cannot be changed.

Adding a key to a declaration, removing one, and adding a declaration are written in the files ([TODO](doc_page_impl_TODO.md#config-declaration-edit)).

### The workspace layer

The workspace file ([the workspace file](doc_page_impl_source.md#the-workspace-file)) declares the config of the deployment in its `config` section, with the same three forms as a doc page (`{ Key: value }`, `{ file }` relative to the workspace file, or a list of both); a workspace written in `config.yaml` itself (`workspace: { docPageList, config }`) takes it the same way, and a virtual workspace (`docEntry`) has none. The declarations are read after every doc page's and form the **workspace** layer, one layer over the main doc page's: where the main doc page says how it behaves as a page, the workspace says what this deployment of it (and of the doc pages beside it) wants, so a value there wins over the doc page without touching the doc page's files. It sits below the document levels like the doc page layers, so a document still refines a document-level key.

```yaml
# workspace.yaml
docPageList: [...]
config:
  TagsOverviewPopupAtSidePanelItemIsOn: true    # a choice of this deployment
  # - file: ./workspace-config.yaml             # or a config file, { config, variable }
```

The layer is written like a doc page's (`ConfigLayerDeclared`, storage `workspace`): a value edited in place in its edit mode, through the same edit api route, the workspace file backed up beside itself. `configDoc.workspace.configDeclarationList` carries its declarations.

### The client layer

The client layer is this browser's storage (`localStorage`, one entry per layer and per doc page entry: `doc-config:{layerId}:{entry file}`). It sits above the document levels: a value there wins over what the documents declare, for every document and for part index overrides that declared the key. It is the one layer that takes any key from the page: a key is added (it starts with the page value in effect), changed, and removed, and **Clear cache** drops every value together with the storage entry. It survives a reload.

### Settings panel

The settings button (a gear, left of the sidebar collapse trigger in the sidebar header) opens the settings panel, a popup centered in the browser window, with a fixed height and six tabs. A tab taller than the panel scrolls inside that tab; the title and the tab bars stay put. The panel closes only with the close button at its top right. Dragging the header, aside from its buttons, moves the panel. The tab labels are grey, the active one black, like the text of the config items.

The **Config** tab lists the page keys, the **Component** tab the keys components declare ([Component-level config](#component-level-config)), one group per component that documents can name, and the preferences of packages, a group each (`oa (package)`, [Package-level config](#package-level-config)). Under each sits a second tab line, one tab per config layer in stack order, then **Result**; the tab shown is shared by the two (`DocConfigStore.settingsLayerId`).

```text
Default    every user-settable key, greyed out, beside each "built-in" or "config.yaml configDefault"
{alias}    one tab per doc page of the workspace, named by its alias, the main doc page first: the keys
           that doc page declares, merged, beside each the declaration that decides it (display only).
           the head says whether the layer is applied (the main doc page) or shown only (included by
           which doc page, or a root doc page after the main one)
           [Edit]          the declarations side by side, a column each; any declared value edited in place
Workspace  the keys the workspace file declares, the same way, [Edit] as well
Client     the keys kept in this browser, each with a remove button; "Add a key…" lists the others
           [Clear cache]   drops every value and the storage entry
Result     every key with the value in effect at page level and the level that decided it
           (a doc page level is named docPage:{alias})
```

An item shows the value as written (a variable stays `${name}`), with a control for its type: a switch for `boolean`, a dropdown for `enum`, a number or text field otherwise, a path field with completion for `sourcePath`, the entries of a `stringMap` one row each (`StringMapSettingsItem`: edited in place, and one added, in the client layer; shown elsewhere, since the in-place yaml write sets a scalar or a list, and a mapping is changed in its file); `any` keys are not listed. A key a layer declares but cannot use (unknown, a value of the wrong type) is listed as written, greyed out, with the reason. The header of the panel says which layer is shown and what it is in this workspace (`layer.note`: the main doc page, a doc page included by another, the workspace file) or how it is kept; a layer that cannot be written says why as well, and its items are disabled with the same reason; a write that failed is reported there until dismissed. The **Asset service** tab is not config of the page at all but the folders of the local store of the asset service layer: a change there is written to the store's own file by the development server ([the local store](doc_page_impl_asset.md#the-local-store-folders-fully-reflected)). Below the folders it lists the orphan objects, the objects no block references, and the broken references, and opens the asset panel of an object in place ([Usage](doc_page_impl_asset.md#usage)). It lives in the settings panel because it is where a reader looks for how the page is set up. The **Managed documents** tab is not config either: the virtual roots of the doc pages and the documents the page keeps in them, a new root, a root's name, mode and form, a document's mode and its blocks, and a document made managed through the move dialog ([In the page](doc_page_impl_doc_managed.md#in-the-page)). The **Services** tab is not config either: the service templates of the service backend and its instances, in two areas of cards (the instances with the system ones, none yet), a template with its versions and the creation of an instance from it, an instance with the template it was created from, its apis and its config dashboard ([The Services tab](doc_page_impl_service_dashboard.md#the-services-tab)). The **Workspace** tab draws the workspace the page serves as a graph: its doc pages, which includes which under what alias, and the alias conflicts ([The Workspace tab](doc_page_impl_source.md#the-workspace-tab)). The **API** tab shows the unified api registry: the address a caller outside the page uses, every api with whether it can run and its key, the keyboard maps of the doc pages with the reader's choice of a map, the resolved keys, and the last calls ([The API tab](doc_page_impl_api.md#the-api-tab)). The tabs without layers say in the panel's header where what they show lives. The tab shown is `DocConfigStore.settingsTabId`, kept while the panel is closed.

```text
settings panel, tab of layer L ──► DocConfigStore.layerValueSet / layerDeclarationValueSet / layerKeyAdd ...
                                     │ docEntry: POST config/value ──► one value rewritten in place, backup kept
                                     │           ──► doc-source-change ──► sourceStore.configDoc
                                     │ browser:  localStorage, layer.config (observable)
                                     ▼
            configModelBuild({ ..., layerList })  recomputes  configGlobal / configByDocPath / configPartIndexByPartId
```

A key can be listed but not changeable at the moment: the panel marks the item disabled and says why in its tooltip. `EditBlockEnterMode` is disabled with "editing is available on the development server only" when the page has no edit api, so a built page lists the key but cannot change it; a key whose feature is absent for a similar reason follows the same form. The panel itself is a `ConfigPanel` of `@wwf971/react-comp-misc`, which the application injects through `config.components.ConfigPanel` of `DocPageMdx` (as it injects `SegmentedControl` for the local index, `PathBar` for the path of the Services tab, and `ScrollHorizontal` for the document toolbar); without it the settings button renders nothing. `isHidden`, `isDisabled`, and `disabledReason` on a panel item are the panel's own item properties; the layer tab line is a nested level of `subtab` items, its active tab given through `operationStateByPath`.

Store api of the layers:

```text
layerList, layerGet(layerId)                       the layer objects, in stack order (derived: the definitions expanded
                                                   for the doc pages of the workspace, the objects kept by id)
layerItemListGet(layerId)                          the page keys the layer declares: { key, define, valueDeclared,
                                                   value, isValid, message, origin } (every key for the default layer)
declarationItemListGet(layerId, declarationId)     the same for one declaration
layerGridColumnListGet(layerId)                    the edit mode: the declarations as columns, in stack order
layerGridRowListGet / layerGridCompGroupListGet(layerId)   its rows: per key the cell of every declaration
                                                   and the one the layer takes (declarationIdDeciding)
layerCompGroupListGet / declarationCompGroupListGet   the component keys, one group per component
layerValueSet(layerId, key, value) / layerCompValueSet(layerId, compId, key, value)   a layer of one declaration
layerDeclarationValueSet / layerDeclarationCompValueSet(layerId, declarationId, ...)
layerKeyAddableListGet / layerCompKeyAddableListGet, layerKeyAdd / layerCompKeyAdd, layerValueRemove / layerCompValueRemove
layerIsDeclaringAny(layerId), layerClear(layerId)  whether Clear cache has anything to do; clear it
configDefineListUserSettable                       the definitions the panel lists
isSettingsOpen, settingsOpenSet(isOpen)
settingsTabId, settingsTabIdSet(tabId)             'config' | 'compConfig' | 'assetStore' | 'service' | 'workspace' | 'api'
settingsLayerId, settingsLayerIdSet(layerId)       the layer the Config and Component tabs show, or 'result'
settingsIsDeclarationView, settingsIsDeclarationViewSet   the edit mode of a layer edited per declaration
```

## Document config

### Resolution steps

```text
value of a document-level key K for document D:
1. default        definition default, then config.yaml configDefault.K (the default layer)
2. layers below   the other config layers below the document levels, in stack order:
                  the main doc page (its config declarations, merged; the other doc pages' layers are
                  not applied), then the workspace (the "config" of the workspace file)
3. source         source rules that collected D, in rule order
4. side panel     side-panel nodes that bind D, or a folder node above an item of D, in tree order
5. document       frontmatter config.K of D
6. layers above   the config layers above the document levels, in stack order: client (this browser)
-> a later level replaces the value of an earlier one, key by key; a stringMap is
   merged entry by entry (an entry written null removes the one below)
```

A level only replaces the keys it writes. If a document sets `TagsDisplayAtLinkPosition` in its frontmatter, the other keys keep the values from the earlier levels. A `stringMap` goes one step further, a level replacing only the entries it writes: a doc page ranks its own components in the insert menu (`EditInsertRankByEntry`) without restating the ranks of the package.

A page-level key written at levels 3 to 5 is ignored with a warning. So is an unknown key or a value of the wrong type. When this happens, the earlier value stays in effect. The layers (levels 2 and 6) take both scopes; a layer above the document levels is where a value is meant to win for the whole page, whatever the documents declare.

A page without a document, such as a component panel or an inline side-panel item, uses the page-level value.

Example, with the declarations in order:

```text
entry.yaml        config: TagsDisplayAtLinkIsOn: false            (the main doc page's layer)
workspace.yaml    config: TagsDisplayAtLinkPosition: after         (the workspace layer)
source.yaml       setConfigByPath ~guide/**, TagsDisplayAtLinkIsOn: true
side-panel.yaml   folder "Guide" above ~guide/a.md, TagsDisplayAtLinkPosition: before
~guide/a.md       frontmatter config: TagsDisplayAtLinkIsOn: false
-> ~guide/a.md:   TagsDisplayAtLinkIsOn false (document), TagsDisplayAtLinkPosition before (side panel)
-> ~guide/b.md:   TagsDisplayAtLinkIsOn true (source), TagsDisplayAtLinkPosition before (side panel)
```

### Declaring document config

Every level uses a `config` mapping with the same form as a layer's declaration.

Source rules (`source.yaml`) work like the tag steps of source rules:

```yaml
rules:
  - action: addFolder
    alias: guide
    path: ./guide
    collect: recursive
    config:                   # every file this rule collects
      TagsDisplayAtLinkIsOn: true
  - action: setConfigByPath   # files collected so far, glob on the source path
    pattern: "~guide/api/**"
    config:
      TagsDisplayAtMainPanelIsOn: false
  - action: setConfigByName   # files collected so far, glob on the file name
    pattern: "*.py"
    config:
      TagsDisplayAtMainPanelIsOn: false
```

A file collected by several rules gets their config in rule order. A removed file loses its config together with itself.

Side-panel items (`side-panel.yaml`):

```yaml
tree:
  - id: guide
    text: Guide
    config:                   # every document below this folder
      TagsDisplayAtLinkPosition: before
    children:
      - doc: ~guide/a.md
        config:               # this document; declared later, so it wins
          TagsDisplayAtLinkIsOn: true
      - sourceFolder: ~guide/api
```

`config` on a node applies to the document the node binds and to every document bound by items below it, including items generated from `sourceFolder`. Nodes are read in tree order, so a deeper node overrides its folder. When a document is bound by several items, the later item in tree order wins. A `root` mapping of an included side panel (`include`) can carry `config` like any other property of the including node.

Document frontmatter:

```markdown
---
title: API reference
config:
  TagsDisplayAtLinkIsOn: true
  TagsDisplayAtLinkPosition: before
---
```

The vite plugin reads source and frontmatter config at build time and puts it in the manifest (`entry.configSource`, `entry.configFrontmatter`). The side-panel level is read in the browser while the side-panel tree is built. Validation happens in the browser, where the key definitions are known, including the ones added by the application.

### Part index level

A hosted part index belongs to its index document, so its links follow that document's config, whichever document is shown beside it. `part.index.config` on the part root of the side panel can replace document-level keys for the hosted index only:

```yaml
- id: guide
  part:
    index:
      docId: guide
      componentId: guide-index
      config:
        TagsDisplayAtLinkIsOn: true
        TagsDisplayAtLinkPosition: before
```

```text
hosted index of part P, index document D:
  levels 1-5 of D  <  part.index.config of P  <  layers above (for the declared keys)  <  inline level
```

The level does not change the config of D itself: the same index rendered inside D, and every other component of D, keep levels 1-5. Page-level keys, unknown keys, and invalid values are ignored with a warning, as at the other levels. `DocConfigStore.configPartIndexOverrideGet(partId)` returns the validated keys; the index host passes them as `config.configDocOverride`.

### Inline level

Some features also accept a value on one single use, which wins over every level. Document links take a title marker, for example `[Setup](setup.md "tags:before")`. The marker forms are described in [Tag system](doc_page_impl_tag.md#tags-beside-links).

## Config service

`DocConfigStore` owns the config model as a mobx computed value. It is derived from the manifest, the side-panel tree, and the config layers, so during development it follows source and configuration changes without separate refresh logic. Renderers query it through the config service, a stable object available as `useDocStores().configStore.configService`:

```text
configGlobalGet()               { key: value } of every key, page level
valueGlobalGet(key)             one page-level value
configDocGet(docPath)           { key: value } of every key, resolved for one document
valueDocGet(docPath, key)       one resolved value
levelDocGet(docPath, key)       level that decided it: a layer id (default, docPage:{alias}, workspace, client)
                                | source | sidePanel | doc
configDefineListGet()           every key definition
compConfigGet(compId, docPath)  { key: value } of a component's own keys, resolved for one document
compConfigDefineListGet(compId) the keys a component declares
packageConfigGet(name, docPath) { key: value } of the preferences of a package, resolved for one document
packageConfigDefineListGet(name)   the keys of a package's group
```

Calls from observer components are tracked by mobx. Side-panel item renderers receive the page-level values and the service directly in their `config` (`config.configGlobal`, `config.configService`). See [Side panel design](doc_page_impl_side_panel.md#renderer-interface).

## Adding keys

A new feature adds its key definitions to `configDefineListBuiltin` in `lib/doc-config-define.js`, then reads the values through the config service. An application can define its own keys through `DocPageMdx` `config.configDefineList`, using the same form. A definition with an existing key replaces the built-in one.

```js
{
  key: 'TagsDisplayAtLinkPosition', type: 'enum', valueList: ['before', 'after'], valueDefault: 'after', scope: 'doc',
  description: 'Where the tags of a link target appear, before or after the link text.',
}
```

Supported types are `boolean`, `string`, `number`, `enum` (with `valueList`), `stringList`, `stringMap`, `sourcePath`, and `any`. `null` is accepted only when it is the default, and it means "not set". `valuePattern`, a regular expression as text, is matched by every string of a `string`, `stringList` or `stringMap` value. `description` is the text of the key in the settings panel; `isUserSettable: false` keeps a key out of the panel (the default is listed).

A `stringMap` is a mapping of names to strings, the one type that is not replaced by a later level: it is **merged entry by entry** (`configValueMerge`), a later level adding entries and replacing those it names, an entry written `null` removing the one below. So a value set for a few names (the rank of one component) never erases what the levels below say of the others, at every level: the layers, the declarations of one layer, source rules, side-panel items, frontmatter. Its default is a mapping (`{}`), never `null`.

### Ranks

A value that orders things (`EditInsertRankByEntry`, the entries of the insert menu) is a **rank**, in the manner of LexoRank: a string of the digits `0`-`9` and the letters `a`-`z`, never ending with `0`, compared character by character by code unit (never by the locale or the length): `c` < `ci` < `d` < `d5` < `e`. Read as the digits of a fraction in base 36, every rank lies between 0 and 1 and there is always a rank between two, so a thing is put between two others by a rank between theirs and nothing else is renumbered; the trailing `0` is excluded because `c0` would be `c` again. A thing without a rank comes after every ranked one, and the unranked keep an order of their own. Ranks are given with gaps (`c`, `e`, `g`, …) to leave room for single letters, and a longer rank fits anywhere: between `c` and `d` lies `ci`.

`lib/doc-rank.js` holds the rule for every user: `rankIsValid`, `rankCompare`, `rankOrderCompare` (a ranked thing before an unranked one, 0 when the caller's own order decides), `rankBetween(before, after)` (a rank strictly between two, `''` for an open end: `rankBetween('c', 'd')` is `ci`), and `RANK_PATTERN_TEXT`, the `valuePattern` of a key holding ranks. It is pure, and a package orders its own things with it without the page as `@wwf971/react-doc/rank` (the package cv files its papers in folders by rank).

A `sourcePath` key holds a string that names a folder or a file of the doc page source by its source path (`~root/…` of the declaring doc page, or `~page:root/…`, [source paths](doc_page_impl_source.md#source-paths)). The definition says what it names with `pathSpec` ([path completion](doc_page_impl_source.md#path-completion): `{ kind: 'dir' | 'file' | 'any', extList?, rootIdList?, dirPath? }`), and the settings panel edits it with completion from the doc page source service layer (`SourcePathInput`: an `EditValueInline`, a dropdown of `sourceStore.pathComplete(typed, pathSpec)` below it, arrow keys and Enter; a click outside commits, and the path ends at the right of the value column), instead of a plain text field. A revert button appears before the path when there is something to go back to. While the path is being edited and its text differs from the value it had when the editing started, the button resets the text to that value; nothing is written and the field stays in edit mode. Once an edit has been written, the panel remembers the value the item had before its first edit of the page session (`DocConfigStore.settingsValueOriginalByItemId`, by item, so per layer), and the button writes that value back, an ordinary write of the layer; an edit back to the remembered value, by the button or by hand, forgets it and the button disappears. The value is validated as a string; a path that does not exist is still accepted, since a folder for files the page creates may not exist yet. The field says so instead: a warning icon before the path, while it is typed too, when it names no folder (or no file, by `pathSpec.kind`) of the source (`DocSourceStore.pathMissingWarningGet`, `SourcePathInput` `isMissingWarned`); the icon's place is kept whether it shows or not, so the path never moves as the warning comes and goes.

## Component-level config

A component may need settings of its own: where `Image` writes a pasted image, whether it asks before replacing one. They are config of the page in every way (declared at the same levels, overridden per document, written in every layer), yet they are not keys of the page: they belong to one component, their names make sense only beside it, and an application with thirty components would otherwise fill the key list with keys nobody can place. So a component declares its own keys, and they are kept under their own mapping everywhere a page key is written.

### What a component exposes to the config system

A registered component tells the page about itself through the `expose` option of its definition ([What a component exposes](doc_page_impl_mdx_comp.md#what-a-component-exposes)), an object of named facts. The names the page knows are standard and checked at registration; any other name is kept as written for a host or a later feature. Each standard name is read by one part of the page:

| name | read by | what it declares |
| --- | --- | --- |
| `meta` | the config system, the edit layer | facts about the component as one object: `label` and `description`, `isReadOnly` (no edit mode at all), `isEditSourceAccepted` (whether the built-in source edit mode is offered), `isInsertCommon` (listed directly in the insert menu), **`configDefineList`, the shape of its component-level config**, and **`configPackage`, the group of the package-level config it carries** ([Package-level config](#package-level-config)) |
| `icon` | the insert menu, the mode menu | a component drawing the icon at any size |
| `viewModeList` | the mode menu, `RegisteredComp` | the ways its data is displayed, handed to it as `config.viewMode` |
| `editModeList` | the mode menu, the edit layer | the ways its data is edited in place, beside the built-in `source` mode |
| `sourceDefaultCreate` | the insert menu | the factory of the source of a new block, given the document it goes to |

Only `meta.configDefineList` and `meta.configPackage` concern this document: the config system reads them to know which keys a component and a package have (`compConfigDefineByCompIdBuild`, `lib/doc-config-define.js`) and nothing else of the exposure; the modes and the icon are the subject of [MDX components](doc_page_impl_mdx_comp.md#what-a-component-exposes) and [MDX document in-place editing](doc_page_impl_edit.md#component-edit-mode). The shape of config is what a component exposes, never its values: the values come from the levels and layers below and reach the component resolved.

### Declaring component keys

A component declares its keys in `expose.meta.configDefineList`, the same form as a page key without `scope` (every component key is document-level). `Image` and `ImageGrid` share one list (`imageConfigDefineList`), so a key set for pasting applies to both:

```js
compDefine(Image, {
  expose: {
    meta: {
      label: 'Image',
      configDefineList: [
        { key: 'FileStoreDir', type: 'sourcePath', pathSpec: { kind: 'dir' }, valueDefault: null,
          description: 'The folder of the source a pasted image is written to.' },
        { key: 'PasteReplaceConfirmIsOn', type: 'boolean', valueDefault: true,
          description: 'Ask before a pasted image replaces the current one.' },
      ],
    },
  },
})
```

Values are set under `compConfig` inside any declaration, by the component's tag name of `compRegistry` (the store turns the name into the component id the keys are declared for, so two names of one component share its keys):

```yaml
# config.yaml: the default layer
configDefault:
  compConfig:
    Image:
      PasteReplaceConfirmIsOn: true

# a doc page config declaration, a source rule, a side-panel node, or frontmatter
config:
  TagsDisplayAtLinkIsOn: true
  compConfig:
    Image:
      FileStoreDir: ~guide/images
```

The resolution is the one of [document config](#resolution-steps), run per owner of keys (a component, or a [package](#package-level-config)): default, the `compConfig` mapping of the layers below (`configDefault`, the doc page declarations), of the source rules, of the side-panel nodes, of the frontmatter, and the layers above (the client layer keeps its component values by component id). The page keys and the component keys never mix: a `compConfig` mapping inside a `config` is not a page key, and a component key written beside the page keys is unknown and warned about. A name that is not in `compRegistry`, or a key the component does not declare, is warned about and ignored like an unknown page key.

A component receives its resolved values as `config.compConfig` (the `config` prop of every registered component, [component registry](doc_page_impl.md#component-registry)), resolved for the document it is rendered in, so a component reads `config.compConfig.FileStoreDir` and knows nothing of the levels. The settings panel lists the component keys on a tab of their own, **Component**, grouped by component name (only components that declare keys and that a tag name maps to appear; a page without such components says so), and a change there is written into the layer shown, as for a page key: in a doc page declaration under the tag name it already uses for the component. The config service answers `compConfigGet(compId, docPath)` and `compConfigDefineListGet(compId)`; the store keeps `layerCompGroupListGet`, `layerCompValueSet`, and `compIdListWithConfig` for the panel.

## Package-level config

A package may have **preferences**: facts about how its components behave that are the same for all of them and that a reader or a doc page chooses once (the oa package: 12 or 24 hours, the first day of a week, the format of a time). Declared per component they would have to be set once per component, and another package could not find them; declared as page keys they would mix with the page's. So a package declares a **group** of keys once, named by the package, and the values are written under their own mapping, beside `compConfig`:

```yaml
config:
  TagsDisplayAtLinkIsOn: true
  packageConfig:
    oa:
      TimeClock: 12h
      TimeWeekStart: sunday
```

**Where the keys are declared.** A package's code reaches the page only through its components, so the group travels with them: one frozen object in the package (`{ name, label, description, configDefineList }`, the definitions in the form of a component's keys), which every component of the package that reads the preferences names in its exposure, `expose.meta.configPackage`. The registry checks its shape at registration (`comp-expose.js`); the store keeps one group per package name (`compConfigDefineByCompIdBuild`: the first object of a name is kept, another object of the same name is warned about), so a component of another package may carry the group too, to be handed its values. The group of oa is `oaConfigPackage` (`package/oa/comp-mdx/time/oa-config.js`).

**How they are resolved.** Exactly as a component's keys, at every level and in every layer: the model takes a package as one more owner of keys, under the owner id `package:{name}` (a tag name has no `:`, so the two never meet). A declaration's `packageConfig` is folded into the owner map of its level (`configOwnerMapOf`), a layer keeps it beside the components (the client layer by the owner id), and a value is written back where it was read (`configOwnerPathOf`: `[packageConfig, name, Key]`, a path the edit api accepts as it accepts `[compConfig, TagName, Key]`). An unknown package name, an unknown key, an invalid value are warned about and ignored, as for a component.

**How they are read.** A component carrying a group is handed the values of its package, resolved for the document it is drawn in, as `config.packageConfig` (`RegisteredComp`); anything else asks the config service, `packageConfigGet(name, docPath)` (and `packageConfigDefineListGet(name)`). A host drawing components without a page (an app holding them in card diagrams) answers none (`packageConfigGet: () => ({})`), and the component takes the defaults of its group: a package reads its preferences through one function of its own that fills what is missing (`oaPreferenceGet`), never `config.packageConfig.Key` bare.

**In the settings panel.** The **Component** tab lists a group per package beside the groups of the components, named by the package and the word *package* (`oa (package)`, `DocConfigStore.ownerLabelGet`), in every layer, edited as a component's.

## Variables

A value that several keys share, such as the folder pasted images go to for `Image` and for `ImageGrid`, is written once as a variable and used as `${name}`. Variables are declared in the `variable` mapping of `config.yaml`, and of a config file of a doc page ([the doc page layers](#the-doc-page-layers)) or of the workspace, whose variables win over those of `config.yaml` (every doc page's are read, whether its layer is applied or not):

```yaml
# .doc-page/config.yaml of the demonstration doc page
variable:
  imageFileStoreDirDefault: ~example/asset-file/image
config:
  compConfig:
    Image:
      FileStoreDir: ${imageFileStoreDirDefault}
    ImageGrid:
      FileStoreDir: ${imageFileStoreDirDefault}
```

`${name}` is replaced in every string value of every level, page keys and component keys alike (`variableExpand`), when the config model is built; a name that is not declared stays as written and is warned about with the place it was found. The settings panel shows and edits a value as written, so a variable is never replaced by what it stands for unless the reader types over it. The mapping of `config.yaml` is one more entry of it, so `config.0.yaml` overrides a variable like any other entry, which is the intended way to point a local checkout at another folder without touching the keys that use it. Variables hold strings, are not nested, and are not read by anything but the config model.

## Implementation files

All config logic uses the `doc-config` prefix:

```text
frontend/src/lib/doc-config-define.js      key definitions, layer definitions (configLayerDefineList, one per doc
                                           page for isPerDocPage: configLayerIdOfDocPage), value validation (shared
                                           with the plugin), configValueMerge (a stringMap entry by entry), the
                                           index of the keys of components and packages (compConfigDefineByCompIdBuild;
                                           configOwnerMapOf, configOwnerPathOf: packageConfig as owner package:{name}),
                                           variableExpand
frontend/src/lib/doc-rank.js               ranks (LexoRank-like): validation, order, a rank between two
frontend/plugin/doc-entry.ts               the doc page layers and the workspace layer: "config" sections and config
                                           files read while the entries and the workspace are loaded, every
                                           declaration with its doc page (docPageAlias, '' for the workspace's),
                                           their variables; "config" and "hotkey" of the workspace file
frontend/plugin/doc-config-source.ts       source and frontmatter levels, called from the source scan
frontend/src/lib/doc-config-side-panel.js  side-panel level, called from page-tree.js
frontend/src/lib/doc-config-model.js       resolution into the config model, the layers as a list;
                                           configDeclaredListMerge, the declarations of one layer merged;
                                           configDeclaredCheck, one declaration key by key for the panel
frontend/src/store/doc-config-layer.ts     the layer objects: ConfigLayerPackage (configDefault, read only),
                                           ConfigLayerDeclared (the declarations of one doc page, or of the workspace,
                                           through the edit api where the environment offers editing, DocEnvStore;
                                           isParticipating for the main doc page's and the workspace's),
                                           ConfigLayerBrowser (localStorage), one ConfigLayer surface;
                                           configLayerDefineListExpand (the definitions for a workspace)
frontend/src/store/DocConfigStore.ts       config model owner, the layer list derived from the workspace, the writes,
                                           settings panel state, config service
frontend/plugin/doc-edit-server.ts         POST config/value: one value of a doc page's or the workspace's declaration
                                           rewritten in place, backup
frontend/plugin/doc-yaml-edit.ts           the in-place yaml edit shared with the side-panel text edit
comp-doc/registry/comp-registry.js         compDefine expose: what a component declares about itself
comp-doc/registry/comp-expose.js           the standard names of the exposure, meta.configDefineList among them
comp-mdx/media/image/image/image-paste.js              imageConfigDefineList, the keys shared by Image and ImageGrid
comp-doc/registry/RegisteredComp.jsx       config.compConfig of every rendered component
comp-doc/settings/                         DocSettingsButton (sidebar header), DocSettingsPanel (centered popup of fixed
                                           height; the close button dismisses it; tabs Config / Component / Asset service / Frontend
                                           objects / Managed documents / Services / Workspace / API, a layer tab line in the first two (one tab per layer: Default, each doc
                                           page by alias, Workspace, Client) with Result; DeclarationGrid, the edit mode; adding keys),
                                           assetStoreItemListBuild (the Asset service tab as panel items: folders, orphans),
                                           ServiceSettings (the Services tab: templates, instances),
                                           WorkspaceSettings (the Workspace tab: the doc pages and their includes as a graph),
                                           SourcePathSettingsItem in DocSettingsPanel (a sourcePath key, edited with completion)
comp-doc/source/SourcePathInput.jsx        the editable path with its completion dropdown (doc page source service layer)
```
