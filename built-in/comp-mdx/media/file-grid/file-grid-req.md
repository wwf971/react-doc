# File grid UI behavior

A file grid presents files to download as one group: each drawn as a FileDownload card draws one, in a wrapping row.

```text
wide area:    [▤ quote.pdf   15 KB] [▤ logo.png   25 KB]
              [▤ notes.txt    5 B ]
```

## Source data

````markdown
<!--renderComp=FileGrid-->
```yaml
files:
  - src: asset:local/w7k2a9x01     # an item of the asset service layer, or a file of the source
    name: quote.pdf                # the name shown and downloaded as (default: the last part of src)
    size: 15 KB                    # the size said
  - ./notes.txt                    # a path alone
view: detailed                     # how every file is drawn: detailed (default) | compact
itemWidth: 16rem                   # the width of a file
gap: 0.5rem                        # the space between files
```
````

A new grid holds no files (`files: []`) and says it takes them.

## Using it

- A click on a file downloads it (while a card diagram holding it is edited, a click selects the card instead).
- **Files dropped on the grid are added at its end**: each given to whoever holds the data (`fileCreateRequest`, `../media-file.js`): written into a folder of the source in a document being edited, kept with the diagram in a card of a card diagram being edited (an item of the asset service layer written by its Save, named `asset:local/{itemId}`).
- Files dropped or pasted together on the empty canvas of a card diagram, not all images, become one card of a FileGrid (`expose.fileTake`, `isMany`); images alone become an ImageGrid, one file a FileDownload.

## Edit mode: Files

The grid stays where it is, drawn from the draft: every file has its remove button at its top right (shown the whole time), files dropped are added to the draft, and the bar above it holds how every file is drawn (detailed, compact) and the width of a file. The yaml itself is the built-in source mode.
