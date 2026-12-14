# Time ⇄ Unix timestamp

`ToolTimestamp` is a [tool](./README.md#tools): a converter between a time and a unix timestamp. Type a timestamp and read it as a time in every common form; type a time, in any common form, and read its timestamps in seconds, milliseconds, microseconds and nanoseconds. Each value is copied by the button after it. Nothing typed in it is written into the document: it stays while the page does, the same in edit mode and in a popup of the block. What its block keeps is the **zone** it is set to ([below](#its-zone)).

<!--renderComp=ToolTimestamp-->
```yaml
zone: local
```

Typed after `/` as `/timestamp` (or `/tool-timestamp`, `/unix-time`, `/epoch`); in the insert menu under *Tool › Time ⇄ Unix timestamp*. A click in it is the tool's: its block is edited by its Edit button only.

## One field for both

<!--renderComp=DiagramText-->
```text
 typed                  read as                        shown
 1796873696         ──► seconds (10 digits)        ──► 2026-12-10 12:34:56 +09
 1796873696789      ──► milliseconds (13 digits)   ──► 2026-12-10 12:34:56.789 +09
 20261210           ──► a day (Digits)             ──► 2026-12-10 00:00:00 +09
                        or seconds, offered beside ──► 1970-08-23 21:06:50 +09
 12/10/2026 3:04 PM ──► month first (or day first) ──► 1796882640
 令和8年12月10日    ──► Japanese era               ──► 1796828400
 (nothing)          ──► now, as it goes
```

- **A number is a timestamp.** Its unit is guessed from its digits: up to 11 are seconds (to the year 5138), up to 14 milliseconds, up to 17 microseconds, more nanoseconds. **Unit** says what it was read in (*Auto*) and takes another. Every digit is kept: a timestamp of nanoseconds has 19 digits, and the tool counts in nanoseconds exactly (a number of JavaScript would round it). Decimals are read (`1796873696.5`), and so are separators of thousands (`1,796,873,696`, `1_796_873_696`) and an exponent (`1.7969e9`).
- **A text is a time**, read by **Recognize** or by a **Pattern** written ([below](#reading-a-text)). A time writing no zone is read in the zone chosen (**Zone**).
- **Read two ways, both are offered** (*Read as*): `12/10/2026` is the 10th of December or the 12th of October, the one the reader writes first first (month first in English of the US, Japanese, Chinese and Korean; day first elsewhere); digits that are a day too (`20261210`) are both a day and a timestamp of 1970, the nearer to now first. A click on the other takes it.
- **What is taken is said** under the settings: *no zone written: read in Asia/Tokyo (this browser)*, *no time written: 00:00*, *no day written: today*, *CST read as US Central (-06)*. A day of the week that does not match the date is a warning (*It says Wednesday, but 2026-12-10 is a Thursday*); a text that cannot be read says why, and how far a pattern read it.
- **Nothing typed** shows the moment now, a second at a time.
- **Pick** chooses instead: a day on the calendar, its hour, minute, second and millisecond dragged sideways, typed or stepped (**Now** sets them to now). It starts at the moment shown, and reads its clock in the zone chosen.

## Its zone

The tool is **set to a zone**: what a time written without one is read in, and what every moment is shown in (beside UTC). The block keeps it in its yaml, so a page made for a team in India can open on `+05:30`:

<!--renderComp=ToolTimestamp-->
```yaml
zone: "+05:30"
```

| `zone:` | The tool is set to |
| --- | --- |
| `local` (or nothing) | the zone of the browser reading the page, by its name, with its summer time |
| `"+09"`, `"+05:30"`, `"-03:30"`, `"+05:45"` | an offset from UTC: hours from -12 to +14, then the minutes after them (`:30`, `:45`); a number is hours (`9`, `5.5`) |
| `Asia/Tokyo`, `America/New_York` | a zone of the time zone database by its name: its offset at each moment, summer time followed |

It is set where the tool shows it, in two rows: **Zone** says how (*This browser*, *Offset*, *By name*), the row under it sets it. An **offset** is set by its hours, dragged sideways, typed or stepped by − and +, an hour at a time, then the minutes after them, `:00`, `:30` (India, Adelaide, Newfoundland) or `:45` (Nepal, the Chatham Islands); a **name** is chosen in a list searched as it is typed.

- **In edit mode** (the block's Edit button, its mode *Zone*), the zone chosen is the block's: Save writes it into the yaml. A card of a [card diagram](#in-a-card-of-a-diagram) being edited writes it at once, and its edit card offers it too.
- **Read**, the zone chosen is for this view only. The tool says which zone the block keeps, and a button beside it goes back to it; the next time the page is opened, the tool starts at the block's zone again.

A zone the tool does not know (`zone: Mars/Base`) is read as the browser's, and said under the zone. A block written before the tool kept a zone (a line of text) is set to the browser's.

## What it shows

| Row | Example |
| --- | --- |
| Seconds, Milliseconds, Microseconds, Nanoseconds | `1796873696`, `1796873696789`, … (with decimals when the moment has them); the unit typed is marked |
| Here (or In the zone) | `2026-12-10 12:34:56.789 +09`: in the zone the tool is set to |
| UTC | `2026-12-10 03:34:56.789 +00` |
| ISO 8601, ISO 8601 UTC | `2026-12-10T12:34:56.789+09:00`, `2026-12-10T03:34:56.789Z` |
| RFC 2822 | `Thu, 10 Dec 2026 12:34:56 +0900`, as mail and HTTP write a time |
| react-doc | `20261210_12345678+09`: how react-doc names a moment (to the hundredth of a second, its zone in whole hours) |
| In words | `Thursday, December 10, 2026, 12:34 +09`: as the cards of oa write a time, 12 or 24 hours as the [preferences](./time.md#preferences) say |
| From now | `in 3 days 4 h`, `5 min 12 s ago` |
| Day | `Thursday · day 344 · week 2026-W50` (the week of ISO 8601) |

Every time is shown with its zone.

## Reading a text

**Recognize** tries the common patterns, in this order, and a number, and the words *now*, *today*, *yesterday*, *tomorrow* (今, 今日, 昨日, 明日). What it recognizes is exactly this list; **Pattern** › **Common** starts from one of them.

| Pattern | Reads |
| --- | --- |
| ISO 8601 | `2026-12-10T12:34:56.789+09:00`, `2026-12-10T03:34:56Z` |
| Date and time (with slashes, with dots) | `2026-12-10 12:34`, `2026/12/10 3:04 PM`, `2026.12.10`, `2026-1-5` |
| ISO 8601, basic | `20261210T123456Z` |
| react-doc moment | `20261210_12345678+09` |
| Digits | `20261210`, `202612101234`, `20261210123456`, `20261210123456789` |
| Month first, day first (slashes, dots, dashes) | `12/10/2026 3:04 PM`, `10/12/2026 15:04`, `10.12.2026`, `10-12-2026` |
| RFC 2822 | `Thu, 10 Dec 2026 12:34:56 +0900`, `10 Dec 2026` |
| Month name first | `December 10, 2026 at 3:04 PM`, `Dec 10 2026` |
| JavaScript Date, date command | `Thu Dec 10 2026 12:34:56 GMT+0900 (Japan Standard Time)`, `Thu Dec 10 12:34:56 JST 2026` |
| Japanese | `2026年12月10日 12時34分`, `2026年12月10日(木) 午後3:04` |
| Japanese era | `令和8年12月10日`, `平成元年1月8日`, `R8.12.10` |
| A time of day, today | `12:34:56`, `3:04 pm`, `午後3時15分` |
| A month and a day, this year | `12/10 12:34`, `12月10日 15時`, `Dec 10 3 PM` |

Digits and signs of a full-width font (`２０２６年１２月１０日`) are read as digits, and quotes around a text pasted are left out. A zone is written `Z`, `UTC`, `GMT+9`, `+09:00`, `+0900`, `+09`, by its letters (`JST`, `PST`, `CET`, …), or by its name (`Asia/Tokyo`).

**Pattern** reads the text by the pattern written: the letters of [Day.js](https://day.js.org/docs/en/display/format) and Moment, a part that may be missing in `[ ]` (as Java writes one), words kept as they are in `' '`. A letter that is no token stands for itself (the `T` of ISO 8601, 年), a space for any spaces or none. A pattern of strftime (`%Y-%m-%d %H:%M:%S`) is read too. **Change…** beside a pattern recognized takes it, to be changed for a text it does not quite read. The `?` beside the field lists the letters:

| Letters | Read |
| --- | --- |
| `YYYY`, `YY` | the year: `2026`, `26` (69 to 99 in the 1900s) |
| `M`, `MM`, `MMM`, `MMMM` | the month: `1`, `01`, `Jan`, `January` |
| `D`, `DD` | the day: `5`, `05` (`5th` too) |
| `ddd`, `dddd` | the day of the week: `Thu`, `Thursday`, `木`; checked against the date |
| `H`, `HH` (`h`, `hh`) | the hour; with `A`, 1 to 12 |
| `m`, `mm`, `s`, `ss` | the minute, the second |
| `S`, `SS`, `SSS`, … | the decimals of the second: `S` any number of digits, the others exactly as many |
| `A`, `a` | `AM`, `PM`, `a.m.`, `午前`, `午後` |
| `Z` | the zone, written in any of the ways above |
| `E`, `e` | a Japanese era and its year: `令和8`, `R8`, `平成元` |
| `X`, `x` | a unix timestamp in seconds, in milliseconds, inside a text (`'ts='X` reads `ts=1796873696`) |

```text
DD-MM-YY HHmm                    10-12-26 1430
'log' YYYY.MM.DD 'at' HH'h'mm    log 2026.12.10 at 14h30
YYYY-MM-DD[ HH:mm]               2026-12-10, 2026-12-10 14:30
%d/%m/%Y %H:%M                   10/12/2026 14:30
```

What is not in the pattern is taken as when recognizing: no day, today; no year, this year; no time, 00:00; no zone, the zone chosen. A text the pattern does not read says how far it was read and what was wanted next (*Read “2026-”; then the month (2 digits) was wanted, found “1x-10”*).

## In a card of a diagram

A card of a [card diagram](../../cloud-dev-vis/doc/card-diagram-usage.md#a-component-in-a-card) holds the tool as it holds every block, at the size of the cards around it: a converter beside the cards it helps to fill.

<!--renderComp=CardDiagram,height=600-->
```yaml
version: 1
viewport: { view: auto }
nodes:
  - id: tool
    renderer: { type: card-comp }
    position: { x: 0, y: 0 }
    size: { width: 420, height: auto }
    data:
      comp: ToolTimestamp
      lang: yaml
      raw: |
        zone: "+09"
  - id: release
    renderer: { type: card-comp }
    position: { x: 480, y: 0 }
    size: { width: 240, height: auto }
    data:
      comp: EventGeneral
      lang: yaml
      raw: |
        title: Release window
        time: 2026-12-10 12:00~13:00 +09
        description: It opens at 1796871600, as the log writes it.
```

## How it is made

`comp-mdx/tool/timestamp/`: `tool-timestamp.js` holds the moments (a BigInt of nanoseconds since 1970), the zones (an offset, or a name of the time zone database read through the browser's `Intl`, with summer time), the numbers read as timestamps and the forms a moment is written in; `tool-timestamp-pattern.js` the patterns, compiled to a regular expression, the common ones, and recognizing; both pure, tested by `tool-timestamp.test.js` (every common pattern reads its own example). `ToolTimestampStore.js` is what the tool holds while it is shown, kept as the state of its block (`useCompStateStore`); `ToolTimestamp.jsx` draws it with the shared parts of a tool (`comp-mdx/tool/OaTool.jsx`). The zone of the block is read and written by `toolTimestampSettingRead` and `toolTimestampSettingRawBuild`; its mode *Zone* reports the yaml of the block as its draft (`editDraftChange`), and `tool-timestamp-comp.js` offers it to the edit card of a card of a diagram (`dataFields`).
