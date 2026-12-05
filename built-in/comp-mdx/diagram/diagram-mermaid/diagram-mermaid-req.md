# Mermaid block UI behavior

A Mermaid block presents one diagram inside a bounded document area. It should keep the document layout stable while making large diagrams readable.

## Display modes

- **Contain** is the default mode. The complete diagram scales to the available width.
- **Fill** uses the diagram's original size. A horizontal scrollbar appears when the diagram is wider than the block.
- The display-mode button switches the current block between these modes without changing the document source.

## Maximum height

- `config.maxHeight` optionally limits the normal document viewport to a positive pixel value.
- Content taller than the limit remains available through the viewport's vertical scrollbar.
- The limit applies to both contain and fill modes, but not to the expanded view.
- Invalid, zero, and negative values are ignored.

## Toolbar

The toolbar appears when the block is hovered or focused:

```text
[contain / fill] [copy source] [open expanded view]
```

Each action must have an accessible label. Copy copies the Mermaid source rather than rendered SVG markup.

## Horizontal scrolling

In fill mode, a wide diagram supports normal scrollbar use and left-button drag scrolling.

```text
press inside diagram -> drag horizontally -> move viewport -> release
```

While a scroll drag is possible, the diagram must not start browser text selection. Pointer release or cancellation ends the drag. A simple click without movement must not scroll the viewport.

## Expanded view

Expanded view uses the available window area. Dragging pans the diagram, the mouse wheel zooms around the pointer, and double-clicking restores the fitted view. Text selection remains disabled during these direct-manipulation gestures.

## Rendering isolation

Temporary Mermaid rendering must stay inside a hidden, contained host owned by the component. Temporary elements must not change document or window overflow before the final SVG is ready.

## A failed load

Mermaid is loaded once for the page, lazily, the first time a figure needs it (`config.mermaidLoad`). A load that fails (on a dev server, an import asked for while vite bundles its libraries anew, or refused by a browser short of resources) is never kept by the component: the next figure asks for it again.

- A figure whose load failed shows the error inside its frame, as wide as the figure (a long URL wraps), with a **Reload** button (`再読み込み`) that loads the page again. Another attempt in the same page would not help: a Chromium browser keeps a failed `import()` of a module for as long as the page is open, and answers the same URL with the same failure without asking the network.
- A source Mermaid refuses (a syntax error) is the author's: its error has no button, since loading anything again changes nothing.