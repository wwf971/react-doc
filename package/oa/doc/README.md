# oa: office automation

Components for the affairs of daily life and of an office, each a block of a document, and each one a card of a [card diagram](../../cloud-dev-vis/doc/card-diagram-usage.md#a-component-in-a-card) can hold. They describe things one way, set down in the [Standards of oa](./standards.md): what a thing is (an event and its special types), when (a time at its granularity, read as a conservative range), what state it is in (the history of its changes), who and where.

| Component | What it is | Typed after `/` |
| --- | --- | --- |
| [EventGeneral](./event.md) | an event: what, when, who, where, and its status kept as a history of changes | `/event` |
| [Meeting › Reservation › Zoom, Microsoft Teams, Google Meet, General](./meeting.md#a-reservation) (`MeetingReservationZoom` …) | a meeting at a time, an event of a special type: when, who, the link (Join), its number or code, entries of its own, its status | `/meeting-reservation-zoom`, `/meeting-reservation-teams`, … |
| [Meeting › Instance › Zoom, Microsoft Teams, Google Meet, General](./meeting.md#an-instance) (`MeetingInstanceZoom` …) | a meeting joined at any time: its number and passcode, its code or its link, entries of its own, its status | `/meeting-instance-zoom`, `/meeting-instance-teams`, … |
| [CourseOnlineReservation](./course-online.md) | a class of an online course at a time, an event of a special type: the course, when, who gives it, its link, its status | `/course-online-reservation`, `/online-course` |
| [TimetableWeek](./timetable-week.md) | seven days of hours holding the cards at a time, each where its time is | `/timetable-week`, `/timetable` |

The cards at a time keep their time one way, at the granularity it is known (a day, an evening, early November), chosen in a picker (a calendar, the times of a day, the parts of a day, a month, a year) and shown in a format of the reader's choosing, with the preferences of the package (12 or 24 hours, the first day of a week, the parts of a day, a month, a year): [Times](./time.md). The events (an event, and its special types) keep their status as the history of its changes, each at a moment with its zone: [Events](./event.md#its-status).

## How a card is made

Every card shares one look and one way of being edited (`comp-mdx/oa-card/`): `OaCard.jsx` draws a tile with the mark of the kind, where the kind stands in its family over the title (Meeting › Instance), the title with **Join**, its entries, the description (`OaCardKindRender`: every card is drawn from its kind); `OaCardEdit.jsx` is the edit mode **Fields**, every value and entry created, changed, moved and removed on the card itself ([Editability](../../../main/doc_page_impl_edit.md#editability-everything-a-reader-sees-is-edited-where-it-stands)); `oa-card-data.js` reads and writes the data of a **kind** (its fields, in yaml) and offers it to the page (`expose.dataFields` with its `entries`, `expose.timeItem`); `OaCardComp.jsx` makes the component of a kind; `oa-card-define.js` registers a card. A new card is a kind (its fields: how each is drawn, `row`; what it is called, `nameList`; what draws the card, `tone`, `joinUrlOf`, `familyLabelList`), its mark, and one `oaCardDefine` call; a component that should be found in the slash menu says the word typed for it (`meta.slashName`, [Components in the slash menu](../../../main/doc_page_impl_edit_slash.md#components-in-the-slash-menu)); kinds of one thing say where they stand in its family (`meta.family`, [A family of components](../../../main/doc_page_impl_mdx_comp.md#a-family-of-components)).

### A card is its entries

<a id="a-card-is-its-entries"></a>**Every card of oa is its entries**, the design of every card that describes a thing (`oa-card-data.js`). Its head stands in its own places: the title, the status beside it, the description, how its time is written. **Every other key of its yaml is an entry**, in the order written, which is the order the card draws them and the order the author changes:

- **A standard entry** is a key the kind knows: it has a meaning **other cards use**. A time is read by a weekly timetable, a link is opened by **Join**, a meeting number and a passcode are copied by their buttons and joined by. It is known by its id, its label or another of its names, whatever the case and the spaces (`Meeting ID`, `meetingId`, `ID`), and keeps the name it was written with.
- **An entry of its own** is any other key: its name and its text, a label at the left and its value at the right of the row ([principle 14](../../../main/diagram-design-design.md#14-a-value-of-a-key-stands-at-the-right-of-its-row)). Nothing is lost by writing a key the card does not know.
- **Drawn as its field says** (`row`): the time as the line under the title, who and where as a mark and a value across the card, the rest as a label and its value; a value is read whole (in a narrow card it goes under its label), a link cut at its end.
- **Its order is the author's**: a row dragged by its grip on the card, moved by its right-click menu, or dragged in the edit card of a card of a diagram (`dataFields.entries`). An entry is taken away, never emptied away: emptied, it stands, its value to fill; a new card holds the entries it is filled by.
- **A name is typed where it stands**: renamed to a name the kind knows, an entry becomes that standard entry, its text its value; a standard one renamed to a name of its own keeps its text.

- **One face.** Everything a card says is in the sans-serif of the page: the title, a time, a meeting number, a passcode, a link being typed. Figures that should line up are tabular digits (`font-variant-numeric: tabular-nums`), never a monospace face, which belongs to code alone ([Typography](../../../AGENTS.md#typography)).
- **Sized in em.** A card takes `--doc-card-font-size` when a card of a diagram holds it (`font-size: var(--doc-card-font-size, 0.875em)`), so in a diagram it is as large as the cards around it.
- **Nothing moves** as a card enters its edit mode, **and nothing covers its words**: the **+** of the values not written yet, the group of a value open (beside the card), the picker of a time, the field of a link and every menu float outside or under what they belong to.
- **Chosen, not typed**: a time is set in its picker, the people are entries of their own, each removed from its group. How a card is designed for the canvas, and what the first version of these cards did wrong: [Designing for card diagrams](../../../main/diagram-design-design.md).

The timetable (`comp-mdx/timetable/`) is a component holding others: it keeps the blocks of the cards in its data and draws each with its own component ([A component holding others](../../../main/doc_page_impl_mdx_comp.md#a-component-holding-others)).
