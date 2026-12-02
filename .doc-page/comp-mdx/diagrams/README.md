<!-- The object Diagrams of this doc page: the figures explaining db-migration-tool, their console and their tutorial. Its type: ../../object-frontend/w70pu7aog2r--Diagrams/type.yaml. -->

# Diagrams: the figures of db-migration-tool

The figures that explain db-migration-tool (an animation of a migration check run, a canvas of how resources relate, the steps of a process) are the data items of one frontend object of this doc page, **Diagrams** (`.doc-page/object-frontend/w70pu7aog2r--Diagrams/`, its type `db-migration-doc.diagrams` beside it in `type.yaml`). Each figure is the text a block of the card diagram framework reads (the package cloud-dev-vis), kept whole in its item; the object shows them two ways, as two portals:

<!--renderComp=DiagramText-->
```text
frontend object Diagrams (type db-migration-doc.diagrams)
  partition main (tracked)            partition playground (kept out of git)
    /main/overview      scenes          figures tried out
    /main/tutorial      tutorial
    /main/diagram/...   animation | canvas | scenes
    /main/arrange/console  arrange (the folders)
        │                                         │
        ▼                                         ▼
  portal Console  (MigDocPortalConsole)     portal Tutorial  (MigDocPortalTutorial)
  for whoever makes the figures:            for whoever uses db-migration-tool:
  folders, a list or icons, a figure        chapter by chapter, its words and its figure;
  drawn and edited where it is shown        the tool shows it in its window
```

## The figures

| kind | drawn by | what it is |
| --- | --- | --- |
| `animation` | `CardDiagramAnimation` | a card diagram moving between named states (cloud-dev-vis `doc/card-diagram-usage-animation.md`) |
| `canvas` | `CardDiagram` | one card diagram |
| `scenes` | `CardDiagramSwitch` | card diagrams by path in one viewport, scenes held by other items mounted under paths (`doc/card-diagram-usage-flexible-switch.md`) |
| `mermaid` | `DiagramMermaid` (react-doc's built-in) | a flowchart, a sequence, any diagram written in Mermaid's language (the item's text in `mermaid`, not yaml): how a check action is made, `/main/diagram/migration-check-action-creation` |
| `tutorial` | the portal Tutorial | chapters in order, each its words and the figure it shows ([The tutorial](#the-tutorial)) |
| `arrange` | none: the console reads it | the folders of a partition and the order of what each holds ([The console](#the-console)) |

A figure's path is `/{partition}/diagram/{name}` (an ascii name made of its first name, kept when it is renamed). **A figure of main is named in English, in lowercase words joined by hyphens, and figures of one thing share the first words of their names** (the user's rule, 2026-12-02): `migration-check-run`, `migration-check-run-detailed`, `migration-check-run-parts`, `migration-check-action-table-comparison`, `migration-check-action-creation`, `migration-check-plan-document`, `migration-check-flow`; its path is the name (renamed together, the tutorial's `show` with them; a mount names an item by its id and follows). What a figure draws stays in the words of the tool's Japanese; the overview of a partition is `/{partition}/overview`, its tutorial `/{partition}/tutorial`. The partitions: **main**, what this doc page publishes (the tutorial the tool shows reads it), and **playground**, kept out of git, for figures tried out. What the kinds are, their icons and what a new one starts with: `migdoc-kind.js`.

<a id="a-figure"></a>**A figure is drawn by the mode `figure`** of the type (`MigDocFigure`): its item read (`assetTextGet`), drawn by the component of its kind as a block of a document draws its own text (`RegisteredComp`, placement `commentBlock`). A document places one as a block:

````md
<!--renderComp=ObjectFrontend-->
```yaml
object: frontend:w70pu7aog2r
mode: figure
param: { item: /main/diagram/migration-check-run-detailed, height: 560 }
```
````

**It is edited where it is drawn**, as a card of a diagram hosts a component (cloud-dev-vis `CardComp.jsx`): while the object is editable (the console's Edit on, the page writing), the edit modes of its component stand in a strip over it (`EditButtonGroup`: a canvas's and a canvas of scenes' **Visual**); one chosen draws the component in its editor, its bar floating in that strip, and its Save writes the item (a new head by the item's save mode); Cancel leaves it. What the component writes of itself while read (`dataReplaceRequest`) is written into the item too. An animation has no visual editor yet (the framework's): it is changed as its text. The console keeps the strip's room while nothing is offered in it (`param.isStripKept`), so turning Edit on moves nothing.

## The console

The portal **Console** (`portal/console/MigDocPortalConsole.jsx`) is the figures as an app for whoever makes them, in the look of cv's portal Desk and built of the same parts: the **desk** of react-comp-misc's Material UI kit (`@react-comp-misc/mui/README.md#the-desk`), imported by its name (`@wwf971/react-comp-misc/mui/desk`, Material UI from its `material.js`), with no package of cv loaded (it was cv's desk kit until 2026-12-02).

<!--renderComp=DiagramText-->
```text
┌ [▣ Console⌄] │ Diagrams 3 items [⌕ find] [Edit] [+ New ⌄]          [Tutorial] [Doc page] ┐
├──────────────┬──────────────────────────────────────────────────────────────────────────┤
│ Every fig. 3 │ Every figure › Main                                                       │
│ PARTITIONS   │ Main  tracked by git    [New folder] [+ New ⌄] [⇅ Your order] [≣ | ▦]    │
│ ▾ Main     3 │ ┌──────────────────────────────────────────────────────────────────────┐ │
│   Overview   │ │ Overview · Tutorial · folders · figures: a table (FolderView) or tiles │ │
│   Tutorial   │ └──────────────────────────────────────────────────────────────────────┘ │
│   ▸ Check  2 │ a figure: its name typed where it stands, its kind, its path, drawn by   │
│ ▸ Playground │ the mode figure (edited in place while Edit is on)                       │
└──────────────┴──────────────────────────────────────────────────────────────────────────┘
```

- **The places** (`migdoc-console-model.js`, pure, tested): every figure (`/`), a partition (`/main`), a folder (`/main/folder:{id}`), a figure (its item's path). A click enters; the place is the address of the portal (`?portal=…/console&at=/main/diagram/migration-check-run-detailed`), so Back and Forward are the browser's and a place is a link.
- **Folders are the reader's filing**, nothing of a figure: one item `arrange` a partition (`/{partition}/arrange/console`: `folderList [{ id, name, parent, rank }]`, `placeByKey { key: { folder, rank, rankRoot } }`), the shape of cv's archive without its drawers. A figure keeps its path wherever it is filed, so a chapter of the tutorial and a mount of an overview naming it still name it; a folder is named by its id. Folders are of one partition.
- <a id="the-order"></a>**The order is the person's, kept as ranks** (lexorank: `rankMove` of react-comp-misc's `mui/rank.js`, `@react-comp-misc/mui/README.md#ranks`). The order of a place is by `rank`; **Every figure has an order of its own**, by `rankRoot`, written into the arrange of the partition each figure lies in (what is found is shown in that order too). **A thing is ranked the first time its order has to be kept**: nothing is ranked before someone drags; a move ranks the things moved and the unranked ones they pass, and nothing else. The unranked come after, folders first, then the overview, the tutorial and the figures as the object lists them.
- **Which order a list is shown in** is the reader's (`OrderSwitch` of the kit at its top right, remembered in the browser: `migdoc.console.order`): **Your order** (the ranks, dragged) or a column (Name, Kind, Path; Where in Every figure and what is found), either way up, folders first. Rows and tiles are put between others only in Your order; while sorted by a column they are still dropped onto a folder.
- **New** makes a figure at once (an animation, a canvas, a canvas of scenes) in the place shown, with a default name and the smallest document its component draws (`migDocFigureTextStartGet`), opens it, and its name is typed where it is shown. **New folder** makes a folder named in place. A partition without an overview or a tutorial offers to make one.
- **A list or icons** (`PageModeSwitch`, remembered in the browser): the kit's table (columns resized, rows dragged between rows or onto a folder row) or its tiles (a large icon of the kind, dragged between tiles or onto a folder tile). Rows, tiles, the folders at the left and the steps of the path take what is dragged. Dragging needs no Edit: the page writing is enough.
- **The menu of a thing** (a right click, its ⋯): Open, Rename (typed where the thing is shown: its row, its icon, the title of its page; never opened for it), Duplicate (a figure: a copy beside it, named at once), Move out of its folder, Delete (a figure: its item deleted, its versions kept by the asset store; a folder: what it held goes up).
- **Find** lists the figures whose name, path, kind or folders hold every word typed.
- Filing and naming need no Edit, as in cv's Desk; **Edit** is whether a figure is changed where it is drawn. Its words are English: it is for whoever makes the figures.

## The overview

The overview of a partition (`/{partition}/overview`, a canvas of scenes) shows its figures together, brought there by hand: a canvas or a canvas of scenes is mounted under a path of its own (`mountList` with `from: { asset: { store: local, itemId } }`) and embedded in a scene (`scene-embed`) or linked (`scene-link`); an animation is held by a card (`card-comp`, `comp: CardDiagramAnimation`, `lang: asset` naming its item, `props.title` its name on the tile), drawn as a tile that plays it in a dialog. **One level of mounts is read** (a mounted document mounting others is not read: cloud-dev-vis `doc/card-diagram-flexible-switch.md#sources-of-scenes`), so a canvas of scenes that mounts others itself (the flow, which embeds the parts) is held by a card as an animation is (`comp: CardDiagramSwitch`), a tile opening it. The one of main holds the animations of a check run, the flow and the table comparison action.

## The tutorial

The portal **Tutorial** (`portal/tutorial/MigDocPortalTutorial.jsx`) is for whoever uses db-migration-tool: the item `tutorial` of a partition read chapter by chapter (`migdoc-tutorial.js`), each its title, its words (paragraphs split by a blank line) and the figure it shows, drawn read only by the mode `figure`; Previous and Next under it. It is built of the desk too (the bar, the chapters as the places at the left), so in the tool's window it reads as the tool does.

```yaml
# /main/tutorial (kind tutorial)
title: DB Migration Tool
lead: the words over the first chapter
chapterList:
  - id: check-run                     # its place in the address: /main/check-run
    title: 移行検証の実行
    text: |
      paragraphs, a blank line between two
    show: /main/diagram/migration-check-run-detailed      # a figure of the partition
    height: 560                        # optional: the height of the figure
```

- **Its place** is the address of the portal: `/{partition}/{chapter}` (main and the first chapter when left out), and after `?` the language of its own words (`?lang=ja`, else the browser's); the words of the chapters are the item's. **A chapter is always written with its partition** (`migDocTutorialPlaceWrite` given the partition shown): the tool opens the portal at `?lang=ja` alone, and a chapter written alone (`/check-run`) was read as a partition of that name, which has no tutorial (the side panel went empty). An address naming no partition of the object and nothing after it is read as a chapter of the default partition (`migDocTutorialPlaceResolve`).
- **db-migration-tool shows it** in a dialog of its own window (`@react-doc-apps/db-migration/doc/dmt_impl_tutorial.md`), naming the portal by its name alone (`?portal=tutorial`, react-doc `main/doc_page_impl_portal.md#the-address`) and its language as the place (`at=?lang=ja`). In a frame of another app the portal draws no switcher: the app shows the tutorial alone.
- Read only, whatever the page: the figures are drawn with the editing of the object off.

## Making figures

A figure is made in the console (New), or written by a script or an agent through the dev server of the doc page: `POST /__doc-asset/object-frontend/asset/create` with `{ id: w70pu7aog2r, kind, name, pathList: [/main/diagram/{name}], partition: main, lang: yaml, text }`, a change of its text `POST /__doc-asset/item/update` with its head's hash (react-doc `main/doc_page_impl_asset.md`). Never by writing the item files by hand.

**A figure is one canvas** (the user's rule, 2026-12-02: no scenes under scenes for the parts of one thing): what a figure shows side by side (a card, its notes, the card stacked) stands on one canvas, and **its parts are regions** (`scene-box` nodes, the first `whole`, the box shown by default): another figure mounts the item (`mountList`, by its id) and embeds the region alone (`scene-embed` with `box: {region}`, `isFrameHidden: true` for no frame: cloud-dev-vis `doc/card-diagram-usage-flexible-switch.md#showing-a-scene-inside-a-card`). The figures about the migration check are generated by one script from one definition of each part (`script-figure/migration_check_figures.py`: `--out DIR` writes the texts, `--post http://localhost:45182` writes each as the new head of its item; a figure changed by hand is changed there), so a part drawn in several figures is the same; a change is made there and every figure written again.

**The parts of a check run** (`/main/diagram/migration-check-run-parts`, 移行検証の部品): the basic things, designed before the animations: the **plan** (検証計画, a sheet of paper: its title and light lines); a **DB connection** (a small block named **DB接続**, a pool as well: which database it reaches is said by its line, never by its name); the **execution** (検証実行) with **its state in words**, never a skeleton (未実行, 実行中, 実行済み・一部が不合格, 実行済み・すべて合格; the user, 2026-12-03); the **tool** (移行検証ツール, the user's sketch of 2026-12-03): **a frame holding things**, its name at its top, a place inside for each: the plan at the top left, its execution under it, the two DB接続 at the right; **a place with nothing in it is a dashed block** of the size of what goes there, and a thing in it lies exactly on it (edges on edges: what goes in fits without a gap); while an execution runs, **its API requests leave it as one line** from just right of its title (検証実行), parting beyond it into a curve to each DB接続, through which it goes straight (under the word, seen entering and leaving) and on out of the tool to the databases; a place with nothing in it is dashed 2px, dashes of 7 (`dashLength`); the tool in the states the figures use (`tool` empty, `tool-given`, `tool-exec-new`, `tool-exec` running with its requests, `tool-exec-pass`); the two **databases**, the framework's cylinder (`card-database`, drawn as one path: a cylinder put together of ellipses and a box showed its joins, an ellipse's edge keeping its width on the screen and a box's growing with the zoom; grey by `style`, plain by `isBandHidden`); and the **report** written from an execution, **検証レポート（Excel）**: a sheet as Excel draws it, the result of each row (light 一致, grey 差異, black 欠落) in its last column. A region for each (`plan`, `conn`, `exec-new`, `exec-run`, `exec`, `exec-pass`, the five states of the tool, `db-source`, `db-target`, `report`, `report-pass`; a region is 40×40 at least, and never has the id of a node in it). Every handle is drawn without its square (`isMarkerHidden`): a figure is read, never connected to.

**The animation of a check run** (`/main/diagram/migration-check-run`, 移行検証の実行): built of those parts. The tool's places are empty (dashed); the plan waits at its left, the two DB接続 at its right, and each goes to its place; an execution is made in its place (未実行, it freezes the plan); it runs (実行中): its API requests leave it through the DB接続 to the databases; it is done (実行済み・一部が不合格); the report (Excel) is written from it, under the tool. `migration-check-run-detailed` (移行検証の実行（詳細版）) is the older, longer telling: the plan card goes into a machine as a program into a Turing machine, then row by row the outcomes are written on the execution card. Their words are those of the tool's Japanese (移行検証計画, 移行検証実行, 検証レポート, 移行元, 移行先).

**The table comparison action** (`/main/diagram/migration-check-action-table-comparison`, one scene `/card`): an action of a check plan as a card read like a document (a window's bar, a band for each part, rows of key and value), its notes at its right, and further right the card **stacked** as the actions of a plan are (four, each further back 8 right and 8 up; of a card behind only its edges are drawn: frame, bar, bands). Regions `card` (the overview embeds it), `explained` (with the notes), `stack` (the plan document embeds it). The edges are 1px and the bands start at x 1, `width - 2` wide: a 1.5px edge is drawn 1px wide, which left a gap beside each band. A value chosen among options is written as it is (比べる行: 全件), never drawn as a choice (no box, no arrow) nor every option listed (the user, 2026-12-03). **The columns are pairs**: 移行元の列 | 移行先の列 | 比べ方. **What a part of the card means is pointed at**: a curve from its row to a box beside the card saying what it is, what can be chosen and what is set under each choice (テーブル, 比べる行, 特定方法, 列 → 列), in the words of db-migration-tool (`@react-doc-apps/db-migration/doc/chk_impl_action.md`); the region `explained` is the card and its boxes. **The three ways a lookup is compared** (`by: id`, `by: name`, `by: record` of the tool) are said in one line of the box of the columns, and a curve from that line leads to a label opening the scene `/card/lookup` (ルックアップの比べ方): the three stacked, each four tables (the source's at the left, the target's at the right; the table whose column is a lookup above the table it refers to, a row of each in focus), a line 参照 from a lookup to its record and one between the two sides at what is compared (the ID, the name, another key of the record).

**The flow of a migration check** (`/main/diagram/migration-check-flow`, one scene `/flow`, 移行検証の流れ): a swimlane diagram. The lanes run down (`color-block`s with their label at the top: STEP, 担当者, 移行検証ツール, データベース), the steps cut them across (a dashed line, and the step's number and title in the lane STEP): 1 the operator makes three separate things, the plan and two DB接続 (or pools); 2 they are given to the tool (one line, 渡す), each to its place in it; 3 an execution is made in it (未実行); 4 it runs: its API requests go out through the DB接続 to the databases (実行済み・一部が不合格); 5 the report (Excel) written from it goes to the operator; 6 the operator deals with it (対応) and fixes the target database (修正: a word or two on the operator's acts, never their details; the user, 2026-12-03); 7 the same tool makes another execution and runs it, all pass, the migration is done. **The tool is drawn at each step in the state it is in**, each joined to the next by a vertical line. **The operator gives the tool three separate things** (the user, 2026-12-03): the plan and the two DB接続 stand in the operator's lane, apart (no frame joining them, no line between them), in a dashed frame with 作成 on its line, and no words of the act (no 「…を作る」); one line gives them to the tool. The rest of the operator's lane is what it does (reading a report, fixing rows) and the reports given to it. What stands in a lane is a region of the parts, embedded at 0.7 of its size (`scene-embed`, `box`, `isFrameHidden`); a thing in two states is drawn twice and joined by a vertical line; a database is drawn once at the top of its lane with a dashed lifeline down (2px, as strong as the lines reaching it), and what reaches it at a step ends on its lifeline. A line ending where nothing of its own stands (a point of a lifeline, the edge of a part inside an embedded one) ends at a **point**: a box of 12 drawn as nothing, its handle there. **Two graphs (Mermaid), generated with the rest** and held by a card (`card-comp`, `DiagramMermaid`, its item named) in a scene opened by a label: **how an action is made** (`migration-check-action-creation`: the two tables, then what is compared, row count or rows and columns, each its own steps, added to the plan, corrected, saved), opened from the heading of the actions in the plan's details (`/flow/plan/create`); **how a row of a table comparison is judged** (`migration-check-action-column-judgment`: finding its row, then each way of comparing a column its branch, the lookup's three, and what is kept of a row for each outcome), opened from the title of the box of the columns (`/card/judge`). Their labels are text of the svg (`htmlLabels: false`): an html label is measured on the screen, and in a canvas zoomed out it measured small and its words were cut off; a label breaks where a `<br/>` says. **The other kind of action, 行数比較** (`row-count`: the two tables counted, each its rows its conditions keep), is a card above the table comparison in the plan's details, a curve to it from the second card of the stack. The execution as first drawn leads to its details by a line out of its right, level through the tool, and a curve across the lanes to a label beyond them. **The plan as first drawn leads to its details**: a curve rising out of its top to a label above the lanes (`scene-link`, the framework's link to a scene; the user's sketch) opening the scene `/flow/plan` (検証計画の中身): the plan as a sheet, its basic information (基本情報) and its actions as cards stacked (each further back a step right and a step up), drawn without what they say, and a curve from the front card to the table comparison action read in full with what its parts mean (the region `explained` of the action figure, mounted at `/action`). **The execution as first drawn leads to its details** too: a curve from its left to a label in the operator's lane (empty at that step) opening `/flow/exec` (検証実行の中身), as the tool shows an execution (`@react-doc-apps/db-migration/doc/chk_impl_ui.md#the-page-of-an-execution`): its state, the plan it froze, a row per action with a block per batch in its state (すべて一致, 一致しない行あり, 失敗, 待機); a curve from one block to the card of that batch (its range, its counts by outcome, its rows: 移行元の行 | 結果 | 差異、または理由), and from each row a curve to what its outcome means and what is kept of the row (一致, 不一致, 欠落, 複数該当, 判定不可: `chk_impl_action.md#what-becomes-of-a-row`). An execution is as wide as the plan, light lines for what it holds and its result in words under them. **The second execution is derived from the first** (派生, as db-migration-tool derives one: the rows of the outcomes that failed, checked again; `@react-doc-apps/db-migration/doc/chk_impl.md#a-derived-execution`): a line 派生 from the first to the second. An arrowhead is the color of its line (the framework). A line ending on a point reaches it exactly: a point stands its handle's reach (6) inside, as a line ends at the outer side of a handle. The words of every step are in **one** box beside the lanes (the user's rule: never a box for each step): a `card-stack` of texts, placed as they are measured, its count left out (`isCountHidden`).

**The migration check plan** (`/main/diagram/migration-check-plan-document`, one scene `/plan`): the plan in its forms on one canvas: **abstract** at the left (the region `plan` of the parts, the sheet of paper, embedded), the **document** in the middle (in the look of the action card with more parts, as db-migration-tool keeps a plan, `@react-doc-apps/db-migration/doc/chk_impl.md#the-check-plan`: 基本情報 (name, version read, version kept as it was, changes not saved, runnable), parameters, the tables of the plan, option sets, actions in order, option set mappings, options; region `document`), and its **actions** at the right (the region `stack` of the action, embedded), joined to the band of the actions.

## Files

```text
.doc-page/object-frontend/w70pu7aog2r--Diagrams/   the object: object.yaml, type.yaml (its type), item/ (main, playground)
.doc-page/comp-mdx/diagrams/
  comp.yaml, migdoc-figure-comp.js    the mode figure (MigDocFigure)
  MigDocFigure.jsx, .css              a figure drawn and edited by its component; a tutorial as its outline
  migdoc-kind.js                      the kinds, their components, icons, what a new one starts with
  migdoc-console-model.js, .test.mjs  the places of the console (pure): partitions, folders, order, moves
  MigDocConsoleStore.js               the state of the console and its writes
  migdoc-tutorial.js                  a tutorial read, its place in the address
  portal/
    comp.yaml, migdoc-portal-comp.js  the two portals, each exposing "portal"
    console/MigDocPortalConsole.jsx, .css
    tutorial/MigDocPortalTutorial.jsx, .css
```

<a id="tests"></a>The model is tested with node, its import of react-doc resolved by cv's hook: `node --import {cv}/test/react-doc-resolve.js --test .doc-page/comp-mdx/diagrams/*.test.mjs`. The portals are checked in a browser, on a server of this doc page of one's own (`react-doc dev …`), trying writes in the partition playground.
