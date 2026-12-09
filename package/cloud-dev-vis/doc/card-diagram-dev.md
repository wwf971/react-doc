---
title: Developing on the Card Diagram Framework
description: Which layer a change or a fix belongs to (the application, the framework, the component a card holds), how to tell, and what to check before calling it done.
---

This is the document to read **before fixing or building something seen on a canvas**: a card of an application's board, a component held by a card, a bar or a handle of the editor. Three layers draw what a reader sees there, and a problem seen in one application is often not that application's. To draw with the framework, read [card-diagram-usage.md](card-diagram-usage.md); to change the framework itself, its standards and checklists are in [card-diagram.md](card-diagram.md); to design a component a canvas may hold, [Designing for card diagrams](../../../main/diagram-design-design.md).

## Read this first: fix it in the layer where it is wrong

> **A problem is fixed in the lowest layer that has it.** When something looks or behaves wrong on a canvas, find out whether the same thing goes wrong wherever that layer is used, and fix it there. An application never patches what a layer under it gets wrong: no stylesheet of the app overriding a component's look, no wrapper redoing what the framework does, no copy of a component with one thing changed.

<!--renderComp=DiagramText-->
```text
the application      a react-doc package or an app holding     its own kinds of cards, its data, where it is kept
                     diagrams (a board, a drawboard, a flow)   and when it is written, its rules, its words
        │ holds
the framework        cloud-dev-vis card-diagram: the canvas,   what every diagram does: select, move, resize,
                     the editor, the kinds (card-comp, ...)    draw lines, hold a component in a card, its bars
        │ holds
the component        an MDX component a card holds (Code,      what that component is wherever it stands: in a
                     MathBlock, ImageGrid, ...), and the       block of a document, in a card, in a popup
                     shared pieces of the page (CodeEditor,
                     EditFloatingPanel, the buttons' css)
```

- **Wrong wherever the component stands** (a block of a document shows it too, or would if it were tried there): the component's. Fix it in the component, or in the shared piece of the page it draws with.
- **Wrong on every card of every diagram** (a card of a doc page's diagram shows it too, whatever the application): the framework's. Fix it in the framework, generic, with its test and its document ([card-diagram.md](card-diagram.md): its standards apply).
- **Wrong only because of what the application decides** (its data, its rules, its own kinds of cards, the words of its domain): the application's.

The converse holds as firmly: **nothing of one application's meaning goes down into the framework or a component** ([No application's meaning in the framework](card-diagram.md#read-this-first-no-applications-meaning-in-the-framework)). A fix moves down only when the layer below is wrong for everyone; a need of one application stays in it, built on the extension points of the layers below.

## How to tell which layer it is

**Reproduce it in another host of the layer you suspect, before changing anything.** A host is cheap to make: a scratch doc page (`react-doc init page <scratch>`, then `react-doc dev <scratch> --port N`) with the component as a block of a document and as a card of a `CardDiagram`.

| what is seen | try it | if it is wrong there too |
| --- | --- | --- |
| a component looks wrong (its margins, an empty state, a line, its fonts) | the component as a block of a document | the component |
| a component edits badly (a popup only, no draft, a value written at every key) | its edit mode in a document, and in a card of a doc page's diagram | the component, or the framework's card if only cards show it |
| a card or its bar looks wrong (heights, clipping, a menu that should not be there) | a card holding another component, in a doc page's diagram | the framework |
| the box of a card cannot be changed, a handle or a gesture is missing | any card of that kind in a doc page's diagram | the framework |
| a control of the page looks wrong in a bar (a group of buttons, a field) | another bar using it (a block's toolbar, a row's toolbar) | the shared piece of the page |
| what is written, where, when, by whom; what is refused | nowhere else: it is the application's | the application |

Then look at it **in every host** once fixed ([It works in every host](../../../main/diagram-design-design.md#11-it-works-in-every-host-and-was-looked-at-in-every-host)): the application, a card of a doc page's diagram, a block of a document. A fix made in a lower layer changes every host; one of them is the one that breaks.

## An example: a code block on a board

An application holding a card diagram as its board (its things written by it at once, [A diagram whose holder writes at once](card-diagram-impl.md#a-diagram-whose-holder-writes-at-once)) made a code block in a card from its create panel. What its user found wrong, and where each was fixed (2026-12-05); nothing of it was the application's:

| what was seen | the layer | the fix |
| --- | --- | --- |
| the component of the card could be switched to another after the card was made | the framework | a card's component is chosen once: the menu of components stands in an empty card (and in one whose component the page lacks), never in the group of a card holding one ([A component in a card](card-diagram-impl.md#a-component-in-a-card)) |
| the lines were typed only in a dialog, and every letter typed was written at once | the component, and the framework | the component: its mode **Lines** types them where they stand, with a draft of its own (*Not saved*, Save, Cancel); the framework: a session of a component's edit mode keeps what the component reports and writes it once, when the session ends ([While a component is edited](card-diagram-impl.md#a-component-in-a-card)) |
| the controls over the card had different heights | the page, and the framework | the height of a group of buttons set by what holds it never reached it (`button.css`: the default is the fallback of the property, never set on the group itself); the bar of a card draws its menus in the group's frame |
| the copy button of an empty block was cut, and an empty line had no height | the component | a block without lines is one line high; an empty line is as high as a line with words (`code-fence.css`), in a document as on a card |
| a card's height could not be changed, only its width | the framework | one resize policy for every node, under the rule of selecting: corners always change both dimensions (giving a size to an axis that follows what it holds), bars outside the middles of the edges change one, a double click on a bar lets a size go, greyed handles say why not ([Resizing](card-diagram-impl.md#resizing)); and the code block fills whatever box the card is given (`config.boxGiven`) |
| no line numbers | the component | line numbers are the component's, decided by the block or by the config of its place: on in a card, off in a document (`CodeBlockLineNumbersInCard`, `CodeBlockLineNumbers`) |

The application's own document only says what it uses: its cards hold a code block, typed in place.

## A canvas draws only what changed

**What is handed to React Flow keeps one identity** (the user, 2026-12-09: Back and Forward of a viewport of scenes stalled for seconds, once until Chrome crashed). React Flow gives its handlers (`onNodeClick`, `onNodeContextMenu`, `onEdgeClick`, …) to every node and line, whose wrappers are memoized on them: a handler written inline, a new function at each render of the canvas, draws every card again each time the canvas renders, and a canvas renders at every change of its nodes (a measurement, a frame of a morph, a step of a transition). A scene of 180 cards switched to was drawn dozens of times over: about 2.7 s of work for one transition, 1.5 s in one frame. So the canvas of a viewport (`SwitchFlow`) and of a diagram (`DiagramERCanvas`) give React Flow handlers made once (`useMemo`), which read the store, the editor and what else they need when they are called; one that is offered only while editing is that same function or `undefined`. A handler added to a canvas follows the rule; an object or an array given as a prop is made once too.

**What reads the layout reads it in one pass.** A box watching whether what it holds overflows it (`DiagramNodeOverflow.js`) is measured with every other box asking in the same frame, all read before any is written, so a scene of many cards entering at once lays the page out once, not once a card.

## Before calling it done

| | |
| --- | --- |
| ☐ | the problem was reproduced in another host of the layer it was fixed in, or shown to belong to one application alone |
| ☐ | the fix is in that layer, generic, named in its own words; nothing of the application that found it is named there |
| ☐ | the layer's tests cover it (a framework change: its store or its pure module; a component: its data module) |
| ☐ | it was looked at in every host: the application, a card of a doc page's diagram, a block of a document |
| ☐ | the layer's document says it (the framework: [card-diagram-impl.md](card-diagram-impl.md); a component: its design document in `main/`); the application's document only says what it uses |
