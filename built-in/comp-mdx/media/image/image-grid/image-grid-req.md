# Image grid UI behavior

An image grid presents related images as one responsive group.

```text
wide area:    [image] [image] [image]
narrow area:  [image]
              [image]
              [image]
```

Rows wrap automatically when the available width becomes too small. Images are centered in every row by default. `itemWidth` controls the preferred item width, and `gap` controls the space between items.

Each entry supports the image block's `src`, `alt`, `caption`, `displayMode`, and `height` options. Its hover toolbar provides display-mode switching, image copy, and expanded pan/zoom.
## Paste and drop

A slot takes a pasted image as an Image does (`../image/image-req.md#paste`): the empty one fills, a filled one asks first. Image files dropped on the grid are added to it, all of them: the empty slots first, the rest at the end, each file kept by whoever holds the data (a folder of the source, or with the card of a diagram as an item of the asset service layer). A drop is the grid's, never one slot's. In its edit mode (*Images*) a drop goes to the draft like a slot added.
