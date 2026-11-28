# Meetings

The meeting cards are one family, drawn as one wherever they are offered: the menus gather them under their path, the card says where it stands over its title, and the edit card of a card holding one switches it to another of the family, its data kept ([A family of components](../../../main/doc_page_impl_mdx_comp.md#a-family-of-components)).

```text
Meeting
├── Instance       a meeting joined at any time: a room, a standing link, a number and a passcode
│   ├── Zoom              MeetingInstanceZoom          /meeting-instance-zoom
│   ├── Microsoft Teams   MeetingInstanceTeams         /meeting-instance-teams
│   ├── Google Meet       MeetingInstanceGoogleMeet    /meeting-instance-google-meet
│   └── General           MeetingInstanceGeneral       /meeting-instance-general     any other service, or a room
└── Reservation    a meeting at a time (a weekly timetable takes it)
    ├── Zoom              MeetingReservationZoom       /meeting-reservation-zoom
    ├── Microsoft Teams   MeetingReservationTeams      /meeting-reservation-teams
    ├── Google Meet       MeetingReservationGoogleMeet /meeting-reservation-google-meet
    └── General           MeetingReservationGeneral    /meeting-reservation-general
```

Each is an [event](./event.md#special-types-of-event) of a special type: a title, its status beside it (kept as the history of its changes), **Join**, its entries, a description.

## Entries

A meeting card is **its entries**, as every card of oa is ([A card is its entries](./README.md#a-card-is-its-entries)): every key written is an entry, in the order written, which is the order the card shows them. A few keys are **standard**: the card knows what they mean and other cards use them. Any other key is an **entry of its own**, its name and its text, kept as written.

<!--renderComp=MeetingInstanceTeams-->
```yaml
title: Design sync
Room: 3F-A                                        # an entry of its own
Meeting ID: 123456789012                          # standard: drawn 123 456 789 012, copied by a button
Passcode: aB3x                                    # standard: copied by a button
url: https://teams.microsoft.com/l/meetup-join/…  # standard: the link Join opens
```

| Standard entry | Every meeting | What it means |
| --- | --- | --- |
| `time` | ✓ | when (a span with its zone: [Times](./time.md)); a weekly timetable reads it. A reservation is at one; an instance may be |
| `people` | ✓ | who joins it, one chip each |
| `place` | ✓ | where: a room, also for a meeting held there and online |
| `url` | ✓ | the link joining it: **Join** opens it; drawn as a link, copied by a button |
| `meetingId` | Zoom, Teams | the number typed in the app (Zoom grouped 3-4-4, Teams by three); copied |
| `passcode` | Zoom, Teams | the code typed after it; copied |
| `meetingCode` | Google Meet | its code, abc-defg-hij; copied |

A standard entry is known by its id, its label or another of its names, whatever the case and the spaces: `Meeting ID`, `meeting id`, `ID`; `Passcode`, `Password`, `パスコード`; `URL`, `Meeting link`, `Join URL`. It keeps the name it was written with. **Join** opens the link, else what the service makes of its number (Zoom: `https://zoom.us/j/{number}`) or code (Meet: `https://meet.google.com/{code}`); Teams and General need the link.

**Edited where they stand** (the edit mode Fields, [Editing](./README.md#how-a-card-is-made)): a name is typed by a click on it (a name the card knows makes it that standard entry), a value beside it; the **+** of the card adds the standard entries not there yet and **an entry of its own** (a name given it, typed at once); a row is dragged by its grip, at its left under the mark of the card, to another place, its line showing where; its right-click menu moves it up or down, renames it, adds one after it, takes it away. An entry taken away is gone; one emptied stays, its value to fill. In the edit card of a card of a diagram, **Entries** lists them in order, each dragged to another place or taken away, **Add an entry** at its end.

## Marks

The tile of a card is the mark of its service, a vector drawing in its own colors on a white tile (`comp-mdx/meeting/MeetingMark.jsx`): the blue camera of Zoom, the plate of Teams, the camera of Google Meet; the general meeting has a mark of its own in the tone of the card. Over the title, where it stands: **Meeting › Instance** or **Meeting › Reservation**.

## A reservation

A meeting at a time: a new one holds its time and its link, ready to fill; its length is read from its time and shown beside it. An older reservation wrote its length apart (`duration: 45`, in minutes): it is read as the end of its time, and written so at the next change.

<!--renderComp=MeetingReservationZoom-->
```yaml
title: Sprint planning
time: 2026-11-25 10:00~10:45 +09
people: [Sato, Tanaka]
url: https://zoom.us/j/81234567890?pwd=example
description: Bring the board of the sprint; decisions go into the notes.
statusHistory:
  - { status: planned, time: 20261118_10000000+09 }
  - { status: confirmed, time: 20261121_16450000+09 }
```

## An instance

A meeting joined at any time: a new one holds what it is joined by (Zoom and Teams: its number and passcode; Google Meet: its code; General: its link and its place). It may be at a time too (`time` at any [granularity](./time.md#granularity): an evening, a day).

<!--renderComp=MeetingInstanceGoogleMeet-->
```yaml
title: Standup
meetingCode: abcdefghij
Dial-in: +81 3 1234 5678
```

## The names of before

The Zoom cards were `MeetingZoomReservation` and `MeetingZoomInstance`. A block or a card written with them is drawn as `MeetingReservationZoom` and `MeetingInstanceZoom` are; they are offered by no menu (`meta.isListed: false`), and the edit card of a card holding one says so and gives it its new name (**Use MeetingInstanceZoom**, its data kept).
