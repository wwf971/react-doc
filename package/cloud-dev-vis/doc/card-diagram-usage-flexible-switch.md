---
title: Card Diagram Scenes
description: CardDiagramSwitch shows many card diagrams in one viewport, by path, moving smoothly between them.
language: en
---

One viewport, many diagrams. `CardDiagramSwitch` holds **scenes**, each a [card diagram](../comp-mdx/power-platform/comp-diagram-er.md) with a **path**. The path bar above the viewport shows where you are: click a segment to go there, or the chevron before it to see the scenes beside it. Its root segment stands at its left end whatever the path, a longer path growing to the right: a path bar is never centered, since a centered one moves where it starts with every change of its length and the reader loses it. A scene can show another scene inside a card; clicking the card zooms into it. At any scene you can pan and zoom, and copy or download what you see as PNG or SVG. `DiagramERSwitch` is the same block with every card of the [Power Platform](../comp-mdx/power-platform/comp-powerplatform.md) series.

The design is in [card-diagram-flexible-switch.md](card-diagram-flexible-switch.md).

## An overview with a card to zoom into

Click the card **Detail** (or the segment of the path bar, after that). The line's label and the note below it open scenes too.

<!--renderComp=CardDiagramSwitch,height=520,title=An overview-->
```yaml
version: 1
sceneList:
  - path: /overview
    label: Overview
    diagram:
      defaults:
        connection: { renderer: { type: smoothstep } }
      nodes:
        - id: source
          renderer: { type: card-note }
          position: { x: 0, y: 130 }
          size: { width: 200, height: auto }
          data: { title: Source, text: Reads the rows, tone: blue }
          handles: [{ id: out, direction: out, anchor: { side: right } }]
        - id: note
          renderer: { type: scene-link }
          position: { x: 0, y: 240 }
          link: /overview/moved
          data: { title: Open a scene with nodes in common, icon: arrow-right-left, tone: teal }
        - id: detail
          renderer: { type: scene-embed }
          position: { x: 360, y: 0 }
          size: { width: 480, height: 360 }
          data: { scene: /overview/detail, title: Detail, subtitle: another scene, inside a card, icon: table, tone: green }
          handles: [{ id: in, direction: in, anchor: { side: left } }]
      connections:
        - id: source-detail
          source: { nodeId: source, handleId: out }
          target: { nodeId: detail, handleId: in }
          label: { text: open it }
          link: /overview/detail
  - path: /overview/detail
    label: Detail
    diagram:
      defaults:
        connection: { renderer: { type: smoothstep } }
      nodes:
        - id: orders
          renderer: { type: table }
          position: { x: 0, y: 0 }
          size: { width: 300, height: auto }
          data:
            name: orders
            fields: [{ id: name, label: Column }, { id: type, label: Type }]
            rows:
              - { id: id, name: id, type: uuid }
              - { id: customer, name: customer, type: lookup }
          handles: [{ id: customer, direction: out, anchor: { target: row/customer, side: right } }]
        - id: customers
          renderer: { type: table }
          position: { x: 440, y: 40 }
          size: { width: 300, height: auto }
          data:
            name: customers
            fields: [{ id: name, label: Column }, { id: type, label: Type }]
            rows:
              - { id: id, name: id, type: uuid }
          handles: [{ id: id, direction: in, anchor: { target: row/id, side: left } }]
      connections:
        - { id: lookup, source: { nodeId: orders, handleId: customer }, target: { nodeId: customers, handleId: id } }
  - path: /overview/moved
    label: Moved
    diagram:
      nodes:
        - id: source
          renderer: { type: card-note }
          position: { x: 300, y: 0 }
          size: { width: 320, height: auto }
          data: { title: Source, text: Reads the rows, tone: blue }
        - id: note
          renderer: { type: scene-link }
          position: { x: 300, y: 120 }
          link: /overview
          data: { title: Back to the overview, icon: arrow-right-left, tone: teal }
```

## The document

| Key | Meaning |
| --- | --- |
| `sceneList` | the scenes: `path`, `label`, `description`, `diagram`, or [`viewList`](#views-of-a-scene) for more than one view of it, optionally `box`, `tabs`, `labelItemList` for [more than words in the menu](card-diagram-flexible-switch.md#the-path-bar), `title` (and a view's `title`) for the heading over the scene when it is focused, its `label` without one, or `isTitleHidden: true` for none ([The title of a scene](card-diagram-flexible-switch.md#the-title-of-a-scene)) |
| `root` | the scene shown first; the first of the list by default |
| `title`, `height` | the block; `data.height` of the marker wins, as `data.path` names another first scene |
| `compConfig` `SceneTitleAlign` | not a key of the document: a component key a doc page sets in its config (`left`, the default, or `center`), for where the title of a scene focused stands ([The title of a scene](card-diagram-flexible-switch.md#the-title-of-a-scene)) |
| `depthMax` | how deep scenes inside cards are drawn, 3 by default (`data.depthMax` of the marker wins): a card past it shows a note and opens the scene on a click ([Depth](card-diagram-flexible-switch.md#presentation-context)) |
| `defaults` | what every `diagram` starts with |
| `mountList` | scenes held elsewhere shown under a path of this block ([Scenes held elsewhere](#scenes-held-elsewhere)) |
| `transition` | `secondPortal`, `secondMorph`, `secondCamera`, `secondScroll`: how long a step lasts |

A diagram is the [usual format](../comp-mdx/power-platform/comp-diagram-er.md), with one more field on a node and on a connection, and on a cell of a [matrix](card-diagram-impl.md#node-registries): **`link`**, the path a click on it opens (`/path#item` also scrolls to an item of a stack there). On a connection, the label becomes the button.

Two conventions keep a scene readable, in a generator as by hand: a list of cards **wraps** instead of running on in one row, and what is long **scrolls** in a stack instead of shrinking ([Drawing conventions](card-diagram-usage.md#drawing-conventions)).

## A link to a scene

A node whose job is to open another scene is a **`scene-link`**: a pill with an icon and words, as wide as its words. Write no width.

```yaml
- id: to-mapping
  renderer: { type: scene-link }
  position: { x: 0, y: 240 }
  link: /overview/mapping
  data: { title: Schema mapping, icon: arrow-right-left, tone: teal, statList: [7 tables] }
```

`title` says where it goes, `statList` gives small words under it, and `icon` and `tone` are as on any card. Any other card can have `link` too, when it shows something and a click opens more of it, as a table opens its own scene.

## Showing a scene inside a card

```yaml
- id: detail
  renderer: { type: scene-embed }
  position: { x: 360, y: 0 }
  size: { width: 480, height: 360 }           # a numeric size: the scene fits inside it
  data:
    scene: /overview/detail                     # the path of the scene
    box: focus                                 # optional: a region of it (below), or { x, y, width, height }
    title: Detail                              # optional; the label of the scene by default
    subtitle: another scene
    icon: table
    tone: green                                # blue, teal, green, amber, red, violet, slate
    statList: [12 rows]
    isChromeHidden: false                      # true: only the scene, no title line
    isFrameHidden: false                       # true: the scene alone, filling the card: no frame, title line or margin
    padding: 0.03                              # the margin inside the card, a part of its size; this is the default
  handles: [{ id: in, direction: in, anchor: { side: left } }]
```

**A scene used as a part of others** is embedded alone (`isFrameHidden: true`): the card is the scene and nothing else, as a [view alone in its card](#views-of-a-scene) is, whichever view it shows. So a card drawn once as a scene is shown in other scenes as if drawn there, and several of them can be laid over each other (a pile of the same card, each a little apart). Size the card as the box of the scene and nothing is scaled. Embedded so, it is a part of the scene it stands in, not a way to its own: a click on it opens nothing and the pointer resting on it frames nothing, unless the node names a `link`. A node of the embedded scene that has a `link` of its own (a `scene-link`, a card with `link`) still opens it on a click, as it does in its own scene. Embedded with a `box`, only what meets the box is drawn (and the cards at the ends of a line crossing it), so a scene of many parts can be embedded part by part at no more cost than drawing each part.

A box written or named shows that part alone; what lies outside it stays out, until a click opens the scene. A scene keeps a margin inside its card by default, so nothing of it touches the border of the card, also for a scene inside a scene inside a scene. The nodes of a scene keep their ids when several scenes show them: a switch between two scenes with nodes in common moves those nodes instead of replacing them.

## Views of a scene

A scene can have more than one view and shows one at a time, as [a table card](../comp-mdx/power-platform/comp-diagram-er.md#table-card-views) does. Which one depends on how the scene is presented: focused on the canvas, or embedded, and if embedded, in which scene.

Below, **Orders** shows its cards in this overview, and its matrix while the pointer rests on it. Click the card to focus it: it opens at its detail view. Open **the summary** to see the same scene in another card, as a cylinder with no frame around it. The menu in a title line or the path bar switches between views.

<!--renderComp=CardDiagramSwitch,height=520,title=A scene with views-->
```yaml
version: 1
title: A scene with views
height: 520
sceneList:
  - path: /overview
    label: Overview
    diagram:
      nodes:
        - id: orders
          renderer: { type: scene-embed }
          position: { x: 0, y: 0 }
          size: { width: 560, height: 340 }
          data: { scene: /overview/orders, title: Orders, icon: table, tone: blue }
        - id: other
          renderer: { type: scene-link }
          position: { x: 620, y: 140 }
          link: /overview/summary
          data: { title: Open the summary, icon: arrow-right-left, tone: teal, statList: [The same scene in another card] }
  - path: /overview/summary
    label: Summary
    diagram:
      nodes:
        - id: note
          renderer: { type: card-note }
          position: { x: 0, y: 100 }
          size: { width: 180, height: auto }
          data: { title: A line arrives, text: At the wall of the cylinder, tone: teal }
          handles: [{ id: out, direction: out, anchor: { side: right } }]
        - id: orders
          renderer: { type: scene-embed }
          position: { x: 300, y: 0 }
          size: { width: 320, height: 260 }
          data: { scene: /overview/orders, viewHover: false, title: Orders, icon: table, tone: green }
          handles: [{ id: in, direction: in, anchor: { side: left } }]
      connections:
        - { id: into, source: { nodeId: note, handleId: out }, target: { nodeId: orders, handleId: in } }
  - path: /overview/orders
    label: Orders
    viewDefault:
      - { when: { embedder: /overview/summary }, view: icon }
      - { when: { isEmbedded: true }, view: cards }
      - { view: detail }
    viewHover: matrix
    viewList:
      - id: icon
        label: Icon
        isFrameHiddenEmbedded: true
        isAvailableFocused: false
        diagram:
          nodes:
            - { id: icon, renderer: { type: card-database }, position: { x: 0, y: 0 }, size: { width: 320, height: 260 }, data: { title: Orders, tone: green } }
      - id: cards
        label: Cards
        diagram:
          nodes:
            - { id: order, renderer: { type: card-note }, position: { x: 0, y: 0 }, size: { width: 160, height: auto }, data: { title: Order, tone: blue } }
            - { id: customer, renderer: { type: card-note }, position: { x: 240, y: 0 }, size: { width: 160, height: auto }, data: { title: Customer, tone: amber } }
      - id: matrix
        label: Matrix
        diagram:
          nodes:
            - id: matrix
              renderer: { type: card-matrix }
              position: { x: 0, y: 0 }
              size: { width: 320, height: auto }
              data:
                title: Who refers to whom
                rowAxisLabel: From
                columnAxisLabel: To
                rowHeadWidth: 200
                cellSize: 40
                isDiagonalMarked: true
                rowList: [{ id: order, label: Order }, { id: customer, label: Customer }, { id: item, label: Item }]
                columnList: [{ id: order, label: Order }, { id: customer, label: Customer }, { id: item, label: Item }]
                cellList: [{ row: order, column: customer, title: An order has a customer }, { row: item, column: order, title: An item belongs to an order }]
      - id: detail
        label: Detail
        isAvailableEmbedded: false
        diagram:
          nodes:
            - { id: order, renderer: { type: card-note }, position: { x: 0, y: 160 }, size: { width: 200, height: auto }, data: { title: Order, text: Moves when you switch, tone: blue } }
            - { id: customer, renderer: { type: card-note }, position: { x: 320, y: 0 }, size: { width: 200, height: auto }, data: { title: Customer, text: Moves too, tone: amber } }
            - { id: item, renderer: { type: card-note }, position: { x: 320, y: 320 }, size: { width: 200, height: auto }, data: { title: Item, text: Only in this view, tone: green } }
```

| Key of a scene | Meaning |
| --- | --- |
| `viewList` | `[{ id, label?, description?, diagram, box?, isAvailableEmbedded?, isAvailableFocused?, isFrameHiddenEmbedded? }]`, in place of the `diagram` of the scene. A scene without one has one view, its diagram |
| `viewDefault` | the view shown: an id, or the rules below; the first available view without one |
| `viewHover` | the view shown while a pointer rests on a card embedding the scene: an id, or the rules below. None without one |
| `isViewSwitcherHidden`, `isViewSwitcherHiddenEmbedded`, `isViewSwitcherHiddenFocused` | no menu: anywhere, in what embeds it, in the path bar |
| `viewSwitcherLayout` | `menu` (the default) or `tabs`: [views as tabs](#views-as-tabs) where a stack item embeds the scene |
| `isViewSearchable` | with tabs, a field finding a view by the words of its label, description or id |

**The rules** are read in order and the first match wins. A view not available in that presentation is passed over.

```yaml
viewDefault:
  - { when: { embedder: /overview/summary }, view: matrix }     # embedded directly in this scene
  - { when: { embedder: [/reports/*, /plan] }, view: brief }    # below /reports, or in /plan
  - { when: { isEmbedded: true }, view: cards }                 # embedded anywhere else
  - { view: detail }                                            # otherwise: focused
```

`when` takes `isEmbedded`, `isFocused` and `embedder`. The embedder is the scene **directly** holding this one, which need not be its parent among the paths. In code, `viewDefault` may also be a function of the [presentation](card-diagram-flexible-switch.md#presentation-context).

**What is shown**, first to last: a view the reader chose there, what the embedding asks for (`view` on a `scene-embed` or an item of a stack), `viewDefault`, the first available. What the reader chose lasts while the block is on the page, separately for focused and for each scene embedding it.

**A hover view** replaces what a `scene-embed` shows while a pointer rests on it. A card may ask for another with `viewHover` in its data, or for none with `viewHover: false`. It is a preview of opening the card: a click zooms in through the hover view, and on the way back it stays on the card until the camera has left. A view the reader chose on a card stands, with no hover over it. Nothing happens on a touch screen, a card inside an embedded scene, or an item of a stack, whose height follows its view and would jump.

**A view alone in its card** (`isFrameHiddenEmbedded: true`) has no frame, title line or margin: a card showing it is just that view, filling the card. A line still ends at the side of the card, where a handle is, so **draw the view at the size of the card** and it reaches what the line arrives at; a `card-database` does, its wall being at the side and its curve at the top and the bottom. The title line keeps its room, so a card going between this view and a framed one moves nothing, and the frame fades in.

**A path can name a view**, wherever a path is written: `link: /overview/orders@matrix`, `data.path`, a state of an animation. A path naming no view opens the view chosen for focusing it.

```yaml
- id: orders
  renderer: { type: scene-embed }
  data: { scene: /overview/orders, view: matrix, title: Orders }    # this card asks for a view
```

### Views as tabs

Many things of one kind, each a diagram of its own (the mappings of a project, the tables of a database), are best one scene whose views they are, offered as tabs:

```yaml
- path: /plan/mapping
  label: Schema mapping
  viewSwitcherLayout: tabs
  isViewSearchable: true
  viewList:
    - { id: account, label: Account → Customer, description: account → customer, diagram: { ... } }
    - { id: order, label: Order → Order, description: salesorder → order, diagram: { ... } }
```

Embedded in a [stack](#a-scrolling-stack-of-scenes), the item shows a row under its title: the search field, then one tab per view in one line, moved sideways by the wheel or a drag, never with a scrollbar. A search keeps the tabs whose label, description or id hold every word typed, whatever the case; Enter shows the first, Escape empties the field. A tab shows its view at once, in the item, as the menu does; the item is as tall as the tallest view, so nothing below it moves. Focused (in the path bar) and on a `scene-embed` card the views keep the menu. Unlike [Tabs](#tabs), which arrange nodes of one diagram and make each tab a scene of its own, these switch in place and need no path per tab (the path may still name one: `/plan/mapping@order`).

The frame around the stack below is a `color-block` with `style: { fill: none }`, drawn `around` the stack ([Around other nodes](card-diagram-impl.md#around-other-nodes)), not at numbers of its own.

<!--renderComp=CardDiagramSwitch,height=520,title=Views as tabs-->
```yaml
version: 1
sceneList:
  - path: /plan
    label: Plan
    diagram:
      nodes:
        - id: frame
          renderer: { type: color-block }
          around: { nodeIdList: [stack], padding: { top: 52, right: 24, bottom: 24, left: 24 } }
          style: { fill: none }
          data: { tone: slate, labelSide: top, itemList: [{ id: label, text: '{{icon:archive}} Outputs' }] }
          handles: []
        - id: stack
          renderer: { type: scene-stack }
          position: { x: 0, y: 0 }
          size: { width: 620, height: 420 }
          data:
            title: Plan
            icon: layers
            tone: violet
            itemList:
              - { id: mapping, scene: /plan/mapping, title: Schema mapping, icon: arrow-right-left, tone: teal }
  - path: /plan/mapping
    label: Schema mapping
    viewSwitcherLayout: tabs
    isViewSearchable: true
    viewList:
      - id: account
        label: Account → Customer
        description: account → customer
        diagram:
          nodes:
            - { id: s, renderer: { type: card-note }, position: { x: 0, y: 0 }, size: { width: 180, height: auto }, data: { title: account, text: 4 columns, tone: blue }, handles: [{ id: out, direction: out, anchor: { side: right } }] }
            - { id: t, renderer: { type: card-note }, position: { x: 320, y: 0 }, size: { width: 180, height: auto }, data: { title: customer, text: 4 columns, tone: green }, handles: [{ id: in, direction: in, anchor: { side: left } }] }
          connections: [{ id: st, source: { nodeId: s, handleId: out }, target: { nodeId: t, handleId: in }, label: { text: copy } }]
      - id: order
        label: Order → Order
        description: salesorder → order
        diagram:
          nodes:
            - { id: s, renderer: { type: card-note }, position: { x: 0, y: 0 }, size: { width: 180, height: auto }, data: { title: salesorder, text: 9 columns, tone: blue }, handles: [{ id: out, direction: out, anchor: { side: right } }] }
            - { id: t, renderer: { type: card-note }, position: { x: 320, y: 120 }, size: { width: 180, height: auto }, data: { title: order, text: 8 columns, tone: green }, handles: [{ id: in, direction: in, anchor: { side: left } }] }
          connections: [{ id: st, source: { nodeId: s, handleId: out }, target: { nodeId: t, handleId: in }, label: { text: GUID } }]
      - id: product
        label: Product → Item
        description: product → item
        diagram:
          nodes:
            - { id: s, renderer: { type: card-note }, position: { x: 0, y: 0 }, size: { width: 180, height: auto }, data: { title: product, text: 6 columns, tone: blue }, handles: [{ id: out, direction: out, anchor: { side: right } }] }
            - { id: t, renderer: { type: card-note }, position: { x: 320, y: 0 }, size: { width: 180, height: auto }, data: { title: item, text: 5 columns, tone: green }, handles: [{ id: in, direction: in, anchor: { side: left } }] }
          connections: [{ id: st, source: { nodeId: s, handleId: out }, target: { nodeId: t, handleId: in }, label: { text: copy } }]
```

## A scrolling stack of scenes

A card fits a whole scene inside it, so a tall one gets small. A `scene-stack` holds **scenes and cards one under another in a scrolling area**, each as wide as the area: nothing shrinks to make everything visible. Scroll it with the wheel, which zooms the canvas again once there is nothing left to scroll; click a section to open its scene. The cards on the left scroll it from outside, by a link naming an item: `/list#part`.

### The stack as the outer container

When an overview card is a scrolling report, put a `scene-stack` directly in the overview. Do not wrap it in a `scene-embed` that contains another stack. Use the same node ID and content in its dedicated scene, changing only its position, size, handles, and overview link. Switching between these scenes then moves and resizes the stack itself.

```yaml
id: report:run
renderer: { type: scene-stack }
size: { width: 560, height: 420 }
link: /overview/run
data:
  focusPath: /overview/run
  isFrameVisibleFocused: true
  titleBar: Run report
  itemList: []
```

`focusPath` identifies the stack's dedicated scene. Elsewhere it has embedded presentation; in that scene it has focused presentation, including static masks and measurements. The overview title and its focus icon open that path. Custom title controls keep their own actions. Scrollbar dragging remains available in the overview; the wheel scrolls the stack in its focused scene.

Copies with the same node ID and `focusPath` share a saved scroll position. Their geometry remains separate, so overview and focused sizes may differ. A copy with less scrollable content clamps its displayed position without overwriting the saved position. Without `focusPath`, the existing per-scene scroll behavior is unchanged.

`isFrameVisibleFocused` defaults to `true`. Setting it to `false` hides the focused stack's border and background, not its scrolling behavior or items. Title visibility is controlled separately below. The three migration plan/report containers explicitly keep their frames and titles in both presentations.

### The height of a stack

A stack scrolls inside the height of its node, or takes the height of its items, with no scrollbar. Which one follows the presentation, like the frame and the title:

```yaml
id: report:run
renderer: { type: scene-stack }
size: { width: 560, height: 420 }   # the height it scrolls in, kept for when it is switched back
data:
  focusPath: /overview/run
  isHeightFullEmbedded: true
  isHeightFullFocused: false
  itemList: []
```

Both flags default to `false`. A stack showing a title bar has a button at its right end to switch (*Its height follows what it holds*, *Back to its height*: the words a `card-stack` uses for its reader's full height); in a program, `store.stackHeightFullSet({ path, nodeId, isFull })` and `store.stackHeightIsFull({ path, nodeId })`, `path` defaulting to the current scene. A switch holds for the presentation the stack has in that scene while the block lives, and the other presentation keeps its own. At full height a scene opens fitted to the whole stack, so a tall one starts small, and the reader zooms in; a position to scroll to has no effect there. Switching on the canvas moves nothing but the bottom edge of the stack: the camera stays, the button stays under the pointer, and the items keep their width and scale, so what grows past the canvas is reached by panning. `height: auto` in `size` is another way to write a stack always at full height until switched. Which height applies is decided per scene: a stack without `focusPath` is focused in its own scene wherever that scene is shown, so only `isHeightFullFocused` applies to it.

### The stack title bar

The title bar stays above the scrolling items. Simple text can be written as `data.titleBar: Verification report`. To control its visibility independently in the two presentations:

```yaml
data:
  titleBar:
    text: Verification report
    isVisibleEmbedded: false
    isVisibleFocused: true
  itemList: []
```

**Focused** means the stack belongs to the scene drawn directly on the canvas, not keyboard focus. **Embedded** means its scene is drawn inside another scene's card or stack item. Both visibility flags default to `true`; setting both to `false` hides the title everywhere. A title bar wraps long text and takes space from the scrolling body without changing the outer node's size.

For mixed content, use `itemList` instead of `text`:

```yaml
data:
  titleBar:
    isVisibleEmbedded: false
    isVisibleFocused: true
    itemList:
      - { id: name, type: text, text: Verification report }
      - id: status
        type: component
        comp: ReportStatus
        data: { count: 299 }
  itemList: []
```

Each title item needs a unique nonempty `id`. Text is plain text, not HTML. `ReportStatus` is an example component name: register your component with `placementList: ['visualizationTitle']`. Component items use the standard registry boundary and receive `{ data, config, onEvent }`; no function or import path is stored in the diagram. `config.visualization` supplies `nodeId`, `titleItemId`, `anchorRef`, and `presentation: { path, isEmbedded, isFocused }`. Components should fit their available width and use `onEvent` for the normal page event routing. Their controls neither drag the canvas nor trigger the surrounding scene's click navigation.

Omitting `titleBar` preserves the existing `title`, `subtitle`, `icon`, `statList`, and `isChromeHidden` behavior. An explicit `titleBar` takes precedence over those legacy chrome settings; if its `text` and `itemList` are both omitted, it uses `data.title` as text. The title's `itemList` is separate from the stack's scrolling `data.itemList`.

<!--renderComp=CardDiagramSwitch,height=520,title=A stack-->
```yaml
version: 1
sceneList:
  - path: /list
    label: Sections
    diagram:
      nodes:
        - id: go-first
          renderer: { type: scene-link }
          position: { x: 0, y: 0 }
          link: /list#first
          data: { title: To the first, icon: arrow-right-left, tone: teal }
        - id: go-third
          renderer: { type: scene-link }
          position: { x: 0, y: 70 }
          link: /list#part
          data: { title: To the last, icon: arrow-right-left, tone: teal }
        - id: stack
          renderer: { type: scene-stack }
          position: { x: 230, y: 0 }
          size: { width: 620, height: 460 }
          data:
            title: Sections
            icon: layers
            tone: blue
            statList: [4 items]
            itemList:
              - { id: first, scene: /list/first, title: A wide table, icon: table, tone: teal }
              - { id: figures, node: { renderer: { type: card-note }, data: { title: A card, text: An item may be a card too, tone: amber } } }
              - { id: second, scene: /list/second, title: Two cards, icon: layers, tone: violet }
              - { id: part, scene: /list/first, box: { x: 0, y: 0, width: 620, height: 110 }, title: A part of the first, icon: table, tone: green }
  - path: /list/first
    label: The first
    diagram:
      nodes:
        - id: table
          renderer: { type: table }
          position: { x: 0, y: 0 }
          size: { width: 620, height: auto }
          data:
            name: orders
            fields: [{ id: name, label: Column }, { id: type, label: Type }]
            rows:
              - { id: a, name: id, type: uuid }
              - { id: b, name: customer, type: lookup }
              - { id: c, name: total, type: currency }
              - { id: d, name: status, type: choice }
              - { id: e, name: note, type: text }
  - path: /list/second
    label: The second
    diagram:
      nodes:
        - { id: a, renderer: { type: card-note }, position: { x: 0, y: 0 }, size: { width: 260, height: auto }, data: { title: One, text: A card, tone: blue } }
        - { id: b, renderer: { type: card-note }, position: { x: 320, y: 0 }, size: { width: 260, height: auto }, data: { title: Two, text: Another card, tone: green } }
```

| Key of an item | Meaning |
| --- | --- |
| `id` | unique in the stack; `/path#id` scrolls to it |
| `scene`, or `node` | a scene, as wide as the item; or a card written as a node of a diagram |
| `box`, `padding` | a region of the scene; the margin around it |
| `link` | what a click opens; the scene of the item by default |
| `title`, `subtitle`, `icon`, `tone` | its title line, with its number among the titled items; without a title, no line |

The stack itself takes `title`, `subtitle`, `icon`, `tone`, `statList` and `isChromeHidden`, and a numeric `size`. A state of an [animation over scenes](#under-the-animation-layer) may name an `item` too.

## The bounding box

The **box** of a scene is the part shown by default, and shown when the scene is embedded. Without one, it is everything drawn. The button at the right of the path bar shows it as a red frame, to drag and resize; a scene without one gets one around what it draws. In a block with inline data the box is written into the block; the red frame never appears in a picture.

Write it as `box: { x, y, width, height }` of the scene, or as a node, which is also how a scene has **regions** for its embeddings to name:

```yaml
- { id: whole, renderer: { type: scene-box }, position: { x: 0, y: 0 }, size: { width: 900, height: 600 } }
- { id: focus, renderer: { type: scene-box }, position: { x: 100, y: 80 }, size: { width: 300, height: 200 }, data: { name: Orders only } }
```

The first node is the default box; `data.box: focus` of an embedding shows the other one. In a diagram being edited visually, the bounding box is in the panel of new nodes, and resized by its corners.

## Tabs

A scene can arrange nodes of another scene in tabs. Each tab has a path of its own, below the path of the scene:

```yaml
- path: /overview/tabs
  label: In tabs
  tabs:
    of: /overview                                # the scene whose nodes are arranged
    id: reports                                  # the id of the header node
    position: { x: 0, y: 500 }
    size: { width: 1200, height: 700 }           # of the member shown; no height: its own
    memberList:
      - { id: plan, label: Plan, tone: violet }
      - { id: run, label: Run, tone: amber }
```

A line to a member not shown goes to its tab; a line between two members not shown runs between their tabs, dashed.

<!--renderComp=CardDiagramSwitch,height=500,path=/report/tabs,title=Reports in tabs-->
```yaml
version: 1
defaults:
  connection: { renderer: { type: smoothstep }, markerEnd: arrowClosed }
sceneList:
  - path: /report
    label: Three reports
    diagram:
      nodes:
        - id: tool
          renderer: { type: card-brief }
          position: { x: 310, y: 0 }
          size: { width: 280, height: auto }
          data: { title: The tool, icon: workflow, tone: violet }
          handles: [{ id: out, direction: out, anchor: { side: bottom } }]
        - id: plan
          renderer: { type: card-note }
          position: { x: 0, y: 140 }
          size: { width: 280, height: auto }
          data: { title: Plan, text: What is to be done, tone: violet }
          handles: [{ id: in, direction: in, anchor: { side: top } }, { id: out, direction: out, anchor: { side: right } }]
        - id: run
          renderer: { type: card-note }
          position: { x: 310, y: 140 }
          size: { width: 280, height: auto }
          data: { title: Run, text: What was done, tone: amber }
          handles: [{ id: in, direction: in, anchor: { side: top } }, { id: side, direction: in, anchor: { side: left } }, { id: out, direction: out, anchor: { side: right } }]
        - id: verify
          renderer: { type: card-note }
          position: { x: 620, y: 140 }
          size: { width: 280, height: auto }
          data: { title: Verify, text: What was found, tone: green }
          handles: [{ id: in, direction: in, anchor: { side: top } }, { id: side, direction: in, anchor: { side: left } }]
      connections:
        - { id: tool-plan, source: { nodeId: tool, handleId: out }, target: { nodeId: plan, handleId: in } }
        - { id: tool-run, source: { nodeId: tool, handleId: out }, target: { nodeId: run, handleId: in } }
        - { id: tool-verify, source: { nodeId: tool, handleId: out }, target: { nodeId: verify, handleId: in } }
        - { id: plan-run, source: { nodeId: plan, handleId: out }, target: { nodeId: run, handleId: side } }
        - { id: run-verify, source: { nodeId: run, handleId: out }, target: { nodeId: verify, handleId: side } }
  - path: /report/tabs
    label: In tabs
    tabs:
      of: /report
      id: reports
      position: { x: 0, y: 140 }
      size: { width: 900 }
      memberList:
        - { id: plan, label: Plan, tone: violet }
        - { id: run, label: Run, tone: amber }
        - { id: verify, label: Verify, tone: green }
```

## Focus: a part of a scene, explained

A scene can take a reader through its parts one at a time. List them in `focusList` (on the scene, or on a view of it): the reader chooses one in a panel at the right of the canvas, the part is framed in red, the rest veiled, and a card explaining it stands beside the frame, joined to it by a line. **Whole picture**, first in the panel, takes the frame away. The view does not move by itself: a reader who wants it to ticks **Move the view to the part chosen** at the top of the panel, and the camera then glides to show the frame and its card each time a part is chosen.

```yaml
- path: /shop
  label: Shop
  focusList:
    - id: orders
      label: The orders table                 # in the panel
      nodeIdList: [orders]                    # what the frame surrounds: these nodes, together
      side: right                             # where the card stands: right (the default), left, top, bottom; or at: { x, y }
      width: 420                              # of the card (360 by default)
      title: What the orders table keeps      # of the card (its label without one)
      text: |-                                # its words; an empty line between paragraphs
        One row per order.

        Written once, when the order is paid.
      rowHead: [key, what the row holds]      # optional: the heads of the rows below
      rowList:                                # optional: facts in two columns
        - { label: 'o#{orderId}', text: the order: its customer, its total }
        - { label: 'o#{orderId} / line#{n}', text: one line of the order }
  diagram: { ... }
```

<!--renderComp=CardDiagramSwitch,height=460,title=A scene with focuses-->
```yaml
version: 1
sceneList:
  - path: /shop
    label: Shop
    focusList:
      - id: page
        label: The page
        nodeIdList: [page]
        side: bottom
        text: What a customer opens. It asks the api for everything it shows.
      - id: data
        label: Where orders are kept
        nodeIdList: [api, orders]
        title: The api and its table
        text: The api checks who asks, then reads and writes the orders table.
        rowHead: [key, what the row holds]
        rowList:
          - { label: 'o#{orderId}', text: an order }
          - { label: 'o#{orderId} / line#{n}', text: one line of it }
    diagram:
      defaults:
        connection: { renderer: { type: smoothstep } }
      nodes:
        - { id: page, renderer: { type: card-note }, position: { x: 0, y: 0 }, size: { width: 180, height: auto }, data: { title: The page, tone: blue }, handles: [{ id: out, direction: out, anchor: { side: right } }] }
        - { id: api, renderer: { type: card-note }, position: { x: 280, y: 0 }, size: { width: 180, height: auto }, data: { title: The api, tone: teal }, handles: [{ id: in, direction: in, anchor: { side: left } }, { id: out, direction: out, anchor: { side: right } }] }
        - { id: orders, renderer: { type: card-database }, position: { x: 560, y: -30 }, size: { width: 140, height: 110 }, data: { title: orders, tone: violet }, handles: [{ id: in, direction: in, anchor: { side: left } }] }
      connections:
        - { id: a, source: { nodeId: page, handleId: out }, target: { nodeId: api, handleId: in } }
        - { id: b, source: { nodeId: api, handleId: out }, target: { nodeId: orders, handleId: in } }
```

- **Where the card stands**: beside the frame, on its `side`, its edge facing the frame a little apart, aligned with the frame's start. It may stand over another part of the scene: that part is veiled. Choose the side where the scene has room, or write `at` (where its corner stands, in the units of the scene).
- **One focus, one thing to say**: a node, a group of nodes that work together, a background holding a service. Give a table its own focus and list what its rows hold in `rowList`.
- **The panel keeps a strip at the right** of the viewport (where the viewport is wide enough): the scene is fitted beside it at rest. Fold the panel and the scene takes the strip back.
- A focus is drawn only where the scene is focused on the canvas: embedded in a card, a scene shows none.

How it is drawn: [Focus](card-diagram-flexible-switch.md#focus).

## In several languages

A document's words can be written in several languages, the reader choosing one in the bar of the block. Say the languages at the top of the document, then write any text as a mapping of language to words: a title, the words of a card, the label of a line, the words of a background, a focus and its explanation.

```yaml
version: 1
languageList: [en, jp]                 # the first is shown when the page says nothing else
sceneList:
  - path: /a
    label: { en: Door, jp: 入口 }
    diagram:
      nodes:
        - id: x
          renderer: { type: card-note }
          data: { title: { en: The door, jp: 入口 }, text: '{prefix}--api' }   # a text in one language stays a text
```

- **The switch** stands in the bar of a scene written in more than one language; it holds for every scene of the block. Without a choice, the block is read in the language of the document around it, where the scenes have it, else the first of `languageList`.
- **A text without one of the languages** shows its first words in that language.
- **Edited**: the visual editor edits the scene in the language shown; what is typed is written into that language, and the other languages stay.

How it works: [Languages](card-diagram-flexible-switch.md#languages).

## Under the animation layer

A switching viewport can move between **states** under the clock of the [animation](card-diagram-usage-animation.md): a state names a scene, and a transition plays the way between two scenes. A component generating its scenes passes them to `SwitchAnimation` with this part of the document:

```yaml
stateList:
  - { id: overview, name: Overview, scene: /overview, description: All of it }
  - { id: detail, name: Detail, scene: /overview/detail, box: focus }
  - { id: matrix, name: Matrix, scene: /overview/orders, view: matrix }   # a view of a scene with views
transitionList:                                  # absent: the states run as a chain
  - { from: overview, to: detail, name: Open, second: 1.2 }
```

## Reading and editing

Reading writes nothing but the box the reader adjusted. In edit mode a block is edited two ways: as its yaml text, or **Visual**, the default: the diagram of one scene, or one view of a scene, in the visual editor of the framework (cards, lines, arrangers and its history), and under it the panel with the tab **Scenes**:

| To | Do |
| --- | --- |
| go to a scene or a view | click it in the tree (the keys only select it, Enter opens it), or in the graph of relations beside the tree; a long list of scenes is shown a page at a time, with a filter of its own, and the search of the tab finds anything |
| see how scenes lead to each other | select one: the graph shows what leads to it above and what it leads to below (below its path, embedded, linked, in tabs); its card lists every reference to it, each opening where it stands |
| change a scene, a view, the block | its card in the panel: label, title, path segment and the scene it is under (references follow), the default and hover views, the first scene |
| make, order, remove scenes and views | right-click its row: New scene below, New view, Duplicate, Move up or down, Remove |
| link to a scene, or embed it | drag its row onto the canvas (Alt: embedded), or double-click the canvas: Link to a scene…, Embed a scene…, New scene, linked from here; a link's card says which scene it opens |
| undo | Ctrl/⌘ + Z on the canvas takes back a step of the diagram; the ↶ of the tab (or Ctrl/⌘ + Z in the tree) a step of the block, a whole drawing in a scene left included |

Save writes the document, leaving the rest of the text and its comments as they were ([Editing a block of scenes](card-diagram-flexible-switch.md#editing-a-block-of-scenes)). A block whose scenes are generated from data, such as `DiagramAwsArchitecture`, is edited as text only.

## Scenes held elsewhere

A block may show the scenes of a document held in an asset item under a path of its own, beside its own scenes: a **mount**. Its paths and the links inside it are translated (its `/overview` shows as `/shop/overview`), and they are read-only here; the block links to them, embeds them, stacks them like any scene.

```yaml
mountList:
  - path: /shop
    label: Shop
    from: { asset: { store: local, name: shop scenes } }   # the item holding a document of scenes
    sourcePath: /                                         # the part of it shown; all of it by default
```

The item may also hold a single diagram (the usual format, without `sceneList`): it is one scene at `path`, labelled by `label`. `versionId` (beside `itemId`) shows that version of the item instead of its head.

An own scene may not stand inside a mount, nor two mounts inside each other. A mount that cannot be read is a scene at its path saying why ([Sources of scenes](card-diagram-flexible-switch.md#sources-of-scenes)).

## Words held elsewhere

The words of a document may be held by an asset item of their own, so a generator writes the layout of its scenes and people type its words on the canvas, each kept in one place ([Words kept apart](card-diagram-flexible-switch.md#words-kept-apart)):

```yaml
wordsFrom: { asset: { store: local, itemId: w7gddmrdy4m } }   # the item: words: { step.1: 初期処理, … }
sceneList:
  - path: /flow
    diagram:
      nodes:
        - { id: step1-words, renderer: { type: text }, position: { x: 0, y: 0 }, data: { text: 初期処理, textKey: step.1 } }
        - id: pair-words                                       # a value in the words: the item holds pair.1: 移行元の「{source}」が…
          renderer: { type: text }
          position: { x: 0, y: 40 }
          data: { text: 移行元の「状態」が…, textKey: pair.1, textValues: { source: 状態 } }
        - id: report-sheet                                     # a part of a node: any object in data naming a key
          renderer: { type: card-sheet }
          position: { x: 0, y: 80 }
          data: { rowList: [{ cellList: [{ text: 状態, textKey: sheet.r0c0 }] }] }
```

A place naming a key shows the item's words (the text in the document is the copy shown without it), its values filled in for `{name}`; a word typed on it in the visual session is written into the item on Save, the values written back as `{name}`. `titleKey` (`titleValues`) does the same for `data.title`. A place without a key keeps its words in the document.
