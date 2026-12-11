<!-- Design of the block popup. Parent document: doc_page_impl.md. This is the block-popup design document; other documents link here. -->

# Block Popup: Design

A component block can be opened in a popup dialog: larger than its place in the page, maximizable to the window, and switchable between **View** and **Edit** in the dialog itself. The page provides this once for every component; a component opts in and supplies only its rendering. ExcelUniver, DiagramER, DiagramDataverseEntity and the example application's StockTable use it; every block-like component is expected to ([Block-like MDX components](doc_page_impl_mdx_comp_block.md)).

```text
page (DocPageMdx)                                  document body (reading or edit)
<DocBlockPopup/> ── panelComponent dialog          DocComp ─► RegisteredComp ─► Xxx
   header: [editor bar] [View|Edit] [max] [x]                     │
   content: slot ◄──── element moved ─────────── BlockPopupSurface (config.sourcePath, sourceLine, compId)
        ▲                                                         │ children({ isInPopup })
        │                                                         ▼
DocBlockPopupStore ── mode, editEnter / viewEnter / editCancel ──► DocEditStore (session)
```

## Why the page owns it

The page replaces the subtree a component lives in more often than a reader sees: entering edit mode swaps the reading body for the edit body, and opening a block's session swaps its view renderer for its editor (`DocEditBlock`). A dialog owned by the component would close at each of these. So the dialog, its open state and its maximized state belong to the page (`DocBlockPopupStore`, `DocBlockPopup`), outside the document body; the renderers come and go under it, and whichever renderer of the block is on the page is shown in it. A renderer is not kept alive for the dialog: a replaced renderer is gone, and the new one renders from the block's data as usual.

## Opting in

A component renders itself, in both modes, as the children of `BlockPopupSurface`:

```jsx
<BlockPopupSurface config={config} title={data.title || 'Stock table'} className="not-prose my-2">
  {({ isInPopup }) => (config.isEdit ? <XxxEdit ... isInPopup={isInPopup} /> : <XxxView ... isInPopup={isInPopup} />)}
</BlockPopupSurface>
```

- `config` is the component's config: the block is known from `config.sourcePath`, `config.sourceLine` and `config.compId`.
- `className` is the outer box of the block in the page and carries the block's margins. The component's own root has no outer margins, so it sits flush in the dialog, and in an edit session the geometry lock measures the block from the outer box ([no-jitter rule](doc_page_impl_edit.md#in-place-editing-and-the-no-jitter-rule)).
- `isInPopup` tells the component to fill the dialog (a height of `100%` instead of its height in the page).

The surface shows **the toolbar of the block** at the top right (on hover or focus): the button that opens the dialog, and before it the component's own block actions, which the component hands over as `actionList` (`[{ id, label, Icon, onClick }]`: copy the source, download …; or `{ id, label, Icon, menuItemList }` for a button opening a menu of such items) instead of drawing a floating group of its own. The toolbar is one `.doc-button-group` whose buttons all have one fixed size and one icon size, so the actions of a component and the open button can never differ in size or need offsets tuned to stay apart. In the dialog the same actions stand at the top right of the content. The open button is offered for a comment-marked block of a document (`placement` `commentBlock` with a `sourceLine`) when the host supplies a panel component; elsewhere the surface renders its children in place (with its actions).

<a id="the-surface"></a>**A component with a bar of its own** (the path bar of a block of scenes, the controls of a player) puts the toolbar there instead (`isToolbarOwn`): the surface draws none and hands the render function `popupOpen` (`{ open, buttonRef, label }`, the open button for the component to draw in the look of its bar; null where the popup is not offered, and in the popup) and `toolbar` (the toolbar as one element, `.doc-block-toolbar.is-inline`: its actions, then the open button outside the popup, for a bar whose buttons look like it). The button is then in sight the whole time and no room is kept over the block for a toolbar shown on hover (the user, 2026-12-09: *it only appears when hovering … it should always appear*, and the row kept for it took room).

A surface **outside the documents** (the graph of the Workspace tab of the settings panel) opens in the dialog too when it gives a `popupKey`: its identity is then `panel:{popupKey}`, and the dialog only shows it, without View / Edit.

A component that **a host edits outside the documents** (a figure of a frontend object drawn in a page of its own, its draft written into an asset item by that host) is given that host's edit as `config.popupEdit` ([A host's edit](#a-hosts-edit)), and the dialog's View / Edit works on it.

What the component declares beyond that is what it declares anyway: its edit modes ([What a component exposes](doc_page_impl_mdx_comp.md#what-a-component-exposes)), and, when its draft is not complete until it acts, a step that completes it before a save ([The editor contract](doc_page_impl_edit.md#the-editor-contract), `config.edit.submitPrepareSet`).

## Block identity

The popup names its block by **document, marker line and component** (a surface outside the documents by `panel:{popupKey}`): `{sourcePath}#{sourceLine}#{compId}`. `sourceLine` is the line of the block's marker comment in the content without frontmatter; `remarkCommentComp` gives it to `DocComp` (reading body and edit body alike), and the edit model has the same number as `component.markerLine` ([Block model](doc_page_impl_edit.md#block-model)), which the editor of a session passes on. Two references to the same asset, or two blocks with the same data, are different blocks. The same identity, with an `Anchor` id when one is declared, is the place the usage index of the asset service layer names a block by ([Places in a document](doc_page_impl_nav.md#places-in-a-document)). The block's index in the edit model is found from the marker line when it is needed (entering Edit), so the identity does not depend on the edit model being loaded.

## The element that moves

The surface renders its children once, through a portal, into a container element it creates for itself. While the dialog shows the block, that element is moved into the dialog's content slot; when the dialog closes it moves back (`moveBefore` where the browser has it, so focus and running state survive the move; `appendChild` otherwise). The component is never mounted twice for the move, so an engine keeps its instance, its selection, its undo history and an unsaved draft across opening, maximizing and closing. The surface removes its container when it unmounts.

While the block is in the dialog the page keeps its place: the outer box keeps the height it had when the dialog opened and shows a note. When the dialog closes the focus returns to the button that opened it, without scrolling the page.

More than one surface of a block can exist for a moment (the view renderer and the editor replacing each other); the store shows the one registered last under the block's identity. A dialog without a surface (the body is being recompiled, the block is open in source mode, its component was mounted anew under another key) shows a placeholder with a reload button. `surfaceReload` renders the document anew, waits for the block, and shows it again, also under another key if a surface of the same document, component and title is there, the nearest line first. This happens only on request: done by itself, a surface going away for a moment could pull another block into the dialog. If the block does not come back, the dialog says so, and can still be closed. A surface with a `popupKey` should keep it across mounts, or it depends on this button.

## View and Edit

The mode is not stored by the popup. It is **Edit** while the edit layer has the block open in one of its component's edit modes (the session's block is the popup's block and its mode is not `source`), **View** otherwise. The switch in the dialog header changes it through the edit layer:

- **Edit**: the document goes into edit mode if it is not, its edit model is loaded (`docEditEnsure`), the block is found by its marker line, and its session opens in the component's default edit mode (`sessionBlockStart`). The editor replaces the view renderer and is shown in the dialog.
- **View**: the session is left, which saves it (`sessionLeave`): the editor's completing step runs first, then the draft is written. A failed save stays in Edit, with the message in the editor's bar.
- The editor's **Save** is the same leave; its **Cancel** drops the session (`sessionCancel`) and clears its message. Both return the dialog to View; neither closes it. The document stays in edit mode.
- **Close** returns the block to the page as it is: an open session stays open there, neither saved nor canceled.

<a id="a-hosts-edit"></a>**A host's edit.** A component drawn outside the documents is edited by its host, not by the edit layer (no document holds its lines). The host gives it to the surface as `config.popupEdit` (`BlockPopupHostEdit`: `{ isOffered?, isEditing, isEnabled, reason?, isBusy?, enter(), leave(), cancel?() }`, each act answering `{ code, message? }`); the surface hands it to the store for its token (`surfaceEditSet`, dropped with the surface), and the store's mode, Edit's reason, Edit, View and Cancel ask it instead of the edit layer: Edit is the host's `enter` (the component in its default edit mode), View its `leave` (its draft completed through `config.edit.submitPrepareSet` first, as a session's leave does, then written by the host; a failure stays in Edit with its message), never the documents' edit mode. `isOffered: false` (the host does not edit now) shows no switch. The figures of db-migration-doc are the first (its `MigDocFigure.jsx`): before it, the dialog offered their Edit greyed (no document of theirs could be edited). The switch is `EditViewSwitch` (`comp-doc/edit/EditViewSwitch.jsx`, exported), the one View / Edit control of the page: the block popup, the popup of a document, and a host showing the same state beside what it edits.

One change of mode runs at a time: while it runs (and while a save runs) the switch and the close button do nothing. A failure to enter Edit (the document cannot be compiled, the block is gone, it has no enabled edit mode) is shown in the header and the dialog stays in View.

Edit is offered only where something can be written: without the edit api (a built page) the switch is not shown; for a document that is not an editable file, an asset that cannot be written (read-only snapshot, locked, a reference pinned to an old version) or a block without an enabled edit mode of its component, Edit is disabled with the reason as its tooltip. Before the edit model is loaded the reason is judged from where the block's data comes from (`assetInfo`); the block's edit modes decide when it is.

## The dialog

`DocBlockPopup` renders the host's panel component ([the panel contract](doc_page_impl.md#the-panel-contract)) with the maximize button on and the block's title. The header holds, before the panel's own buttons, the floating bar of the block's editor (the surface points `DocEditBlockFloatContext` at a slot in the header while the block is in the dialog, so `EditFloatingPanel` renders there with the editor's controls and Save / Cancel), the message of a failed change of mode, and the View / Edit switch.

The dialog belongs to the edit session of its block: it carries `doc-edit-popup`, and while a popup is open the edit body does not leave a session on a pointer going down outside the block, since the page behind the dialog cannot be reached. Escape closes the dialog in View; in Edit the block's editor takes it (Escape cancels the session, Ctrl/⌘ + Enter saves it), and a component's own use of a key (a cell editor's Escape) is never taken from it. Menus the component's engine portals to the body stay above the dialog.

Navigating to another page closes the dialog and drops an Edit entry still in flight.

## A dialog of a component

The block popup shows **the block itself**, larger. A component sometimes has a second thing to show apart from its place in the document: its content laid out on pages, as printed; a larger view of one part; a form. That is `PanelPopup` (`comp-doc/popup/PanelPopup.jsx`, exported by the package): the host's panel component ([the panel contract](doc_page_impl.md#the-panel-contract)) with what every dialog of the page does already done.

```jsx
<PanelPopup panelId={`cvJpPages:${config.instanceId}`} title="The pages" isOpen={store.isPagesOpen} onClose={store.pagesClose}
  headerRightContent={<PagesBar />} className="doc-cv-jp-pages-popup">
  <PageFlow ... />
</PanelPopup>
```

- **Its state is the component's**: `isOpen` and what it shows are in the component's store; the dialog only asks to close (`onClose`), by its button and by Escape (a control inside taking Escape itself keeps it open).
- **Its place and size are the page's** (`DocPanelLayoutStore`, by `panelId`): moved by its header, resized by its edges, the size remembered for the next opening, maximized and restored by its button (`isExpandable` of `usePanelLayout`). `className` gives the size it opens in.
- **It is rendered where the component puts it**, so the React contexts of the component reach its content: the pieces of a paginated CV are drawn in the dialog with the cell of the sheet around them.
- **`isModeless`** makes it a panel that floats over the page and leaves the page in use ([the panel contract](doc_page_impl.md#the-panel-contract)): nothing dimmed, a press beside it reaching the page, closed by its button alone (Escape stays the page's). The assistant panel of the package ai-utils floats so over the app it works in (`AssistantDock`).
- Without a panel component of the host there is no dialog, and the content is drawn in place.

The Japanese-style CV of the package cv opens its pages so: **Pages…** in the bar of the sheet shows the A4 pages in a dialog with **Print / PDF** and **Download PDF** in its header, and the sheet stays where it is.

## Inline Tooltips and Dropdowns

The block popup is a dialog. The small overlays that belong to an inline element (the candidate list of an ambiguous link, a tooltip, a dropdown of a cell) are a different case, and they have their own rule: **an inline overlay must not be a plain absolutely positioned descendant.** Documents put such elements inside containers that clip: Fumadocs wraps every Markdown table in an `overflow: auto` element, and hierarchy tables scroll with fixed heights. An absolutely positioned descendant cannot leave those boxes, whatever its z-index, and `overflow-y: visible` alone does not help since the other axis stays `auto`. Removing the overflow breaks wide-table scrolling and is not the fix; table overflow and border-radius stay as they are.

`AnchoredPopover` (`comp-doc/popup/AnchoredPopover.jsx`, exported from the package entry) is the shared surface for these overlays. It renders a `<span popover="manual">` that is shown in the browser's **top layer**, so no ancestor's overflow, transform, or stacking context clips or covers it, while the node stays where React puts it, under its owner: it inherits the owner's styles and context, and DOM containment checks (an outside click, whether a pointer is inside an edit session) treat it as part of the owner. It is placed against an anchor element (below it, above when it does not fit), clamped to the viewport, scrolls its own content when long, and follows scrolling of any ancestor and resizing of the anchor, the popover and the window.

```jsx
import { AnchoredPopover } from '@wwf971/react-doc';

const refAnchor = useRef(null);
<span ref={refAnchor}>
  {label}
  {isOpen ? (
    <AnchoredPopover anchorRef={refAnchor} className="my-menu" role="listbox">
      {items}
    </AnchoredPopover>
  ) : null}
</span>
```

- The caller mounts it **only while open** and owns dismissal, focus and accessibility semantics (roles, keyboard handling). It is not a modal and does not replace the block-popup dialog.
- `placement`: `'below'` (the default) under the anchor, above it when there is no room; `'corner'` **a corner on the top left of the anchor**, a point (a panel opened where the pointer was), right of and below it when it fits, else the other way on that axis, moved inside only when neither fits, the side taken kept while it still fits (`popup-place.js`, `popupCornerPlaceOf`, also what a popup drawn in the page places itself by: cloud-dev-vis `DiagramPopupPlace.js`). `'beside'` **level with the anchor, outside the edge of the box `besideRef`** (what holds the anchor: the card whose value is being edited), on its left, on its right when the left has no room, over the anchor when neither has: the toolbar of a value of a card, which a card of a diagram clips (its body cuts what is beyond its box) and which must never cover the words of the card (oa `OaCardEdit.jsx`, [diagram design](./diagram-design-design.md)). `'over-end'` **over the top edge of the anchor at its right end**, under its bottom edge when there is no room above: a group of a box as a whole (the + of an oa card in place, the left end being the group a card diagram gives the card).
- `isTracked`: the anchor also moves with no scroll and no resize (a node of a canvas panned or zoomed); it is followed every frame while open.
- `isShownFirst`: what it holds mounts only once it is shown. A popover not shown is not displayed, and React runs `autoFocus` before any effect: a field inside taking the focus as it mounts needs this. Otherwise what it holds mounts at once, and the popover is shown in a layout effect, before any effect of its owner or of what it holds (one focusing its first item finds it displayed); it is placed in an effect, once the anchor's ref is attached and what it holds is drawn.
- **A popup opened from inside one in the top layer must be in the top layer too**: a portal into the body stands under the top layer whatever its z-index. The slash menu (`EditSlashMenu`) is shown in the top layer for this reason, since the panel of a double-click on a diagram, which it opens from, stands there.
- It is positioned in an effect after the anchor's ref is attached; unmounting (also the double mount of React Strict Mode) removes the top-layer entry, the observers and the listeners.
- It needs the native Popover API (current Chromium, Firefox and Safari).

`LinkDocRender` uses it for the candidate list of an ambiguous link; the link controller and the candidate-selection events are unchanged. The diagrams of cloud-dev-vis use it, with `placement: 'corner'`, for the panels opened at a point of a canvas (the panel of a double-click, of a line let go, the commands of a scene), so a canvas, a viewport of scenes or a block of the page never clips them. Overlays that already escape clipping need no change: native `title` tooltips, the host `Menu` (portaled to the body), `LinkWarning` (portaled to the body at a fixed position) and the `SourcePathInput` dropdown. A third-party renderer that draws its own inline overlay is not repaired automatically; it must follow the same contract, through this helper or a correctly positioned portal.

**A menu or a small popup stays where it was opened while what holds it scrolls.** The menus of the page are opened while the panes under them can still scroll (the host `Menu` passes the wheel through, `isBackdropScrollPassThrough`), so one placed once at a point of the window would drift off the row or the button it is about. So:

- **The host `Menu`** (react-comp-misc `MenuCore`) follows an anchor: the one given (`config.anchor`), else the element under the point it opens at, the point's offset in it kept, and closes once that element is scrolled out of the container scrolling it. Where it has no room below the point it opens above it (above the button it was opened from), and keeps that side while it is open, so it moves with its anchor instead of being held at an edge of the window. `DocMenu` passes the button it was opened from (`anchorElement`), when the caller has one; a right click needs nothing.
- **Any other popup opened at a point** (a panel of a right click drawn in the page, a small dialog of the side panel, a color picker under its swatch) places itself with `usePointFollow(point, { anchorElement, isSkipped, onLeave })` (react-comp-misc, re-exported by `popup-place.js`): the point it stands at now, following what was under it; `onLeave` once that is scrolled away. `AnchoredPopover` does the same by itself.

The regression `comp-doc/popup/AnchoredPopover.browser.test.mjs` builds a fixture with the real link renderer and popup CSS (stubbing only the tag list), opens it in a headless Chromium at two widths, and checks hit-testing and selection beyond hidden and scrolling table boundaries (also under a transformed ancestor), preserved horizontal table scrolling, scroll tracking, an unrelated tooltip on the same helper, viewport clamping and above-anchor placement, long lists, Strict Mode, and cleanup on unmount. From `main/frontend`:

```sh
DOC_TEST_BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
  node --test ../comp-doc/popup/AnchoredPopover.browser.test.mjs
```

`DOC_TEST_BROWSER` defaults to Windows Edge; without an executable the test is skipped, which is not a verification.

## Files

- `frontend/src/store/DocBlockPopupStore.ts`: the popup, the surfaces, the mode and its changes.
- `comp-doc/popup/DocBlockPopup.jsx`: the dialog of the page.
- `comp-doc/popup/PanelPopup.jsx`: a dialog of a component, for a second thing it shows.
- `comp-doc/popup/BlockPopupSurface.jsx`: what a component renders in; `DocBlockPopup.css`.
- `frontend/src/lib/doc-block-popup-store.test.js`: mode, transitions, failures, navigation, surfaces.
- `comp-doc/popup/AnchoredPopover.jsx`: the top-layer surface of inline tooltips and dropdowns; `AnchoredPopover.css`, `AnchoredPopover.browser.test.mjs`.
