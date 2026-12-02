# Image block UI behavior

An image block displays one image inside a bounded area.

## Source data

MD and MDX may specify `src`, `alt`, `caption`, `displayMode`, `width`, and `height`. Width and height control the image area rather than changing the source image.

In plain Markdown, keep the component marker free of properties and put every authored property in the following YAML block:

````markdown
<!--renderComp=Image-->
```yaml
src: /doc-aux/image/example.png
alt: Example screen
caption: Figure: Example screen
displayMode: contain-auto
width: 520
height: 300
```
````

The YAML block remains readable when a normal Markdown renderer ignores the component marker. Direct MDX may continue to pass the same properties as component attributes.

## Display modes

- **Contain** keeps the complete image visible and preserves its proportions.
- **Contain auto** (`displayMode: contain-auto`) uses the full configured width, keeps the complete image visible, and lets the image area height follow the scaled image's aspect ratio. A configured height is ignored in this mode.
- **Fill** covers the complete image area and may crop the image.

## Toolbar

The toolbar appears when the image is hovered or focused:

```text
[contain / fill] [copy image] [open expanded view]
```

For an image authored with `contain-auto`, the display toggle returns from Fill to Contain auto. Copy places the rendered image on the system clipboard. Expanded view always starts in contain mode. The mouse wheel zooms around the pointer, dragging translates the image, and double-clicking restores contain mode. Escape or the close button closes it.
## Paste

An image is given to an Image by pasting it while the pointer is over it (or while its empty placeholder has focus), or by dropping an image file on it. The Image never writes the file itself: it asks whoever holds its data to keep it (`fileCreateRequest`, `media-file.js`) and sets `src` to what it is answered.

- **In a document** being edited, the file is written into a folder of the source: the component config `FileStoreDir`, or a folder chosen at every paste when "choose folder" is on.
- **In a card of a card diagram** being edited, the card keeps it with the diagram (`config.fileKeep`): it is written as an item of the asset service layer by the diagram's Save, and `src` names it `asset:local/{itemId}` from then on (`main/doc_page_impl_asset.md#files-of-a-components-data`). The placeholder then says only *Paste an image (Ctrl/⌘+V) or drop one here*: there is no folder to choose.
- Over an existing image, a paste or a drop asks first when `PasteReplaceConfirmIsOn` (the default). The file keeps its own name when dropped; an image pasted from a page or a screenshot is named by the moment of the paste (`image-20260101_12000000+09.png`).
- A `src` naming an item is drawn once the page has read it (*Reading the image…* until then).
- In an ImageGrid, a slot takes a paste; a drop is the grid's (`../image-grid/image-grid-req.md`).
