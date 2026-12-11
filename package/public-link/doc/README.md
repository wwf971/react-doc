<!-- The package public-link of react-doc: public links for any app. An address anyone opens without an account, issued by a signed-in owner for a thing of the app, with permissions, a validity, and states by the clock. The package is the owner's side on a page: the store, the panel, the dialogs and the button that issue and manage links, over a link api the host hands in. This document is also the contract of that api: a backend and a host are written to answer it. -->

# public-link

A **public link** is an address that anyone holding it opens **without an account**. A signed-in person, its **owner**, issues it for one thing of an app (a document, a folder), says what it gives and how long it is valid, and can change it, revoke it and forget it later.

This package is the owner's side of that, on a page: the list of the links of one thing, the dialog that issues or changes one, the button for the bar of an app. It keeps no link itself and names no backend. The app using it, the **host**, hands in three things:

<!--renderComp=DiagramText-->
```text
 the owner (signed in)         this package                 handed in by the host
┌───────────────────────┐   ┌───────────────────────┐   ┌─────────────────────────┐
│ issues a link         │   │ PublicLinkButton      │   │ api                     │
│ copies its address    │──►│ PublicLinkPanel       │   │   list create set       │
│ changes it, revokes   │   │ PublicLinkDialog      │──►│   revoke remove         │
│ it, forgets it        │   │ PublicLinkStore       │   │   -> the service        │
│ reads its history     │◄──│   states by the clock │   │ target                  │
└───────────────────────┘   └───────────────────────┘   │   what the links open   │
                                                        │ urlBuild(link)          │
 anyone with the address ── opens it at the service ──► │   the address of a link │
                                                        └─────────────────────────┘
```

- **The service is the truth.** The store asks the link api and shows what it answered. Who may open what is decided by the service at every request of a visitor; the page only shows it.
- **A state is a fact of time.** A link whose time has passed **is** expired, whatever was written. The page says so the moment it is true, without asking again.
- **The package knows no app.** What a link opens (`target`) and what its permissions mean are the host's; the package draws the labels the service declares.

[Public links, demonstrated](./demo.md) runs all of it on a link api kept in the page.

## The concepts

| | |
| --- | --- |
| **link** | one address: an id, its **token** (what the address carries and a visitor sends), what it opens, what it gives, when it ends, a note, its state and the history of its states |
| **target** | what a link opens: an object the host defines (`{ documentId }`). The package hands it to the api as it is and never reads it |
| **permission** | one thing a link gives. The service declares the list (`id`, `label`, `says`); a link gives one of them at least |
| **validity** | until when a link works: a length of time counted from the moment it is set, or no end |
| **state** | `active`, `expired` or `revoked`, below |
| **describe** | what the service says a link may be: its permissions, the bounds and the offered lengths of a validity, how many links are kept at most |
| **note** | one line of the owner's own (for whom, what for). A visitor never sees it |

```text
active ──(its time passes)──► expired ──(a new validity, or no end: set)──► active
   │                              │
   └────────────── revoke ────────┴─────────────────────────────────────► revoked  (final)

remove forgets a link in any state
```

Each change of state is kept in the history of the link, with its time and why: `issued`, `timePassed`, `restored`, `revoked`. The latest entry is the state.

## The contract

The link api is five functions. Each answers a promise of `{ code, message, data }`, and nothing else at the top level: `code` 0 for success, negative for a refusal.

```text
linkApi = {
  list(target)                                      -> data: { linkList: [link], describe }
  create({ target, permissionList, expire, note })  -> data: link
  set({ linkId, permissionList?, expire?, note? })  -> data: link
  revoke({ linkId })                                -> data: link
  remove({ linkId })                                -> data: { linkId }
}

link     = { linkId, token, key?, url, target, permissionList: [id], note,
             state: "active" | "expired" | "revoked",
             stateHistory: [{ state, time, why }],
             timeExpire: time | null, timeCreated: time, timeChanged: time }
describe = { permissionList: [{ id, label, says }],
             durationSec: { min, max, offerList: [3600, 86400, 604800, 2592000] },
             linkCountMax }
expire   = "none"            a link without end
         | { durationSec }   from now, between durationSec.min and durationSec.max
why      = "issued" | "timePassed" | "restored" | "revoked"
time     = "20261204_10000000+09"   yyyymmdd_hhmmss, hundredths of a second, the zone in hours
```

| request | what it does |
| --- | --- |
| `list` | the links of the target, the newest first, and `describe` |
| `create` | issues a link; it works at once. `expire` is required, `note` is `""` when absent |
| `set` | changes what is given. **What is not given is kept.** A validity set on a link that ended makes it active again (`why: restored`) |
| `revoke` | the link stops working at once, for good. A second revoke answers the link as it is |
| `remove` | forgets the link, in any state |

| code | means |
| --- | --- |
| `-1` | an argument out of its grammar (no permission, an unknown one, a validity out of the bounds, a note over 200 characters), or a change of a revoked link |
| `-3` | no such link |
| `-8` | the account may not do this; `data.reason` says why, in the words of the service |
| `-10` | over a limit; `data.limit: "linkCountMax"`: as many links as may be are kept |
| any other | refused, with a `message` |

`-9` is the page's own: the store answers it when the api could not be asked at all.

### For whoever implements a backend

These rules are what the page relies on. `@aws_oa/aws_utils/public_link_util.py` keeps links by them (`LinkBook`), for any service to build on; the [link api in memory](#the-link-api-in-memory) follows them too, and its test is a list of them.

- **The state answered is the state by the clock.** A link whose `timeExpire` has passed is answered `expired` by every request, written or not. A visitor is refused from that moment.
- **The expiry is written when the link is next written.** `set` and `revoke` first add `{ state: expired, why: timePassed }` to the history, **at the time the link ended**, then make their change. Until then the history of an expired link may still end at `active`; the page adds the missing entry itself when it shows the history.
- **`set` on an expired link with `expire`** adds `{ state: active, why: restored }`. With `permissionList` or `note` alone the link stays expired.
- **A change that changes nothing writes nothing**: `timeChanged` stays.
- **`revoke` is final.** `set` of a revoked link is `-1`.
- **The limit counts the links that are not revoked** (expired ones count). One over it is `-10` with `data.limit: "linkCountMax"`.
- **`permissionList` is answered in the order `describe` declares**, whatever order it was asked in.
- **The token is a secret of the owner and of whoever was handed the address.** The owner reads it again in every answer. A visitor is found by it, and learns nothing of the owner.
- **`url` may be `""`.** A service often does not know the address of the page a visitor lands on; the host builds it (`urlBuild`). `key` is optional: what the address carries when it must say more than the token (which instance of the service issued the link). An address is built of `key` when there is one, else of `token`.

### For a host app

A host writes one adapter and gives three things:

- **`api`**: the five functions above over its service. Turn every failure into the shape (a network error, a `401` of a gateway), so the page never sees an exception; the store answers `-9` for one that throws all the same.
- **`target`**: what the links are of. Any object; two targets with the same keys and values are the same target.
- **`urlBuild(link)`**: the address a visitor opens, built of `link.key` or `link.token`. Without it, or when it answers nothing, the page uses `link.url`.

What a link opens for a visitor, and the page a visitor lands on, are the host's and its service's; nothing of this package runs there.

## Wiring it

```jsx
import { PublicLinkStore } from '@react-doc-package/public-link/comp-mdx/link/PublicLinkStore.js';
import { PublicLinkButton } from '@react-doc-package/public-link/comp-mdx/link/PublicLinkButton.jsx';
import { PublicLinkPanel } from '@react-doc-package/public-link/comp-mdx/link/PublicLinkPanel.jsx';

const store = new PublicLinkStore({
  api: linkApi,                                   // the adapter of the host
  target: { documentId },
  urlBuild: (link) => `${location.origin}/open?link=${link.key ?? link.token}`,
});

// in the bar of the app; the panel opens in a dialog
<PublicLinkButton store={store} targetLabel="this document" />

// or the panel itself, in a place of the app
<PublicLinkPanel store={store} targetLabel="this document" />

// when the page lets go of it
store.dispose();
```

- **Importing.** A package or a doc page names this package (`packageDependList` of its `doc-package.yaml`, `packageList` of its entry) and imports its modules as `@react-doc-package/public-link/comp-mdx/link/…`, as above. A package inside this project imports them by a relative path. `public-link.js`, `PublicLinkStore.js` and `public-link-api-memory.js` need no page: a test under node imports them by their path.
- **One store is one target, shown by one panel at a time** (the button brings its own). What is open (a menu, a dialog) is kept in the store, so a second panel of the same target takes a store of its own.
- Another target: a new store, or `store.targetSet(target)`; the components ask for the links again.

## The store

`PublicLinkStore` (MobX): the links of one target, as the service answered them.

```js
new PublicLinkStore({ api, target, urlBuild, timeNowGet, refusalTextGet })
//   timeNowGet       () -> ms: the clock (Date.now)
//   refusalTextGet   (result) -> the words of the host for a refusal it knows, '' otherwise
```

| what is read (observable) | |
| --- | --- |
| `linkList` | the links, the newest first |
| `describe` | what a link may be; `null` before the first answer |
| `status`, `message` | `idle` (not asked yet), `loading`, `ready`, `error`; why the last asking failed |
| `statusCode` | the code of the last answer of `list` (1 before any) |
| `isLoading` | a list is being asked for (also again, while the links stay shown) |
| `busy`, `busyLinkId`, `isBusy` | the write on its way: `''`, `create`, `set`, `revoke`, `remove`, and the link it is about |
| `countActive`, `countKept` | how many links work now; how many are not revoked |
| `issueReason` | why no link can be issued now (the limit), `''` when one can |
| `validityList` | the validities offered: `[{ id, label, durationSec }]`, no end last |
| `timeNow`, `timeNext` | the moment the states are read at; the soonest end of an active link (ms, 0 none) |

| what is asked | answers `{ code, message, data }` |
| --- | --- |
| `load()` | the answer of `list`; fills `linkList` and `describe` |
| `create({ permissionList, expire, note })` | `data`: the link, now first in the list |
| `set({ linkId, permissionList?, expire?, note? })` | `data`: the link, replaced in the list |
| `revoke(link)` | `data`: the link. `link`: its id, or anything with a `linkId` |
| `remove(link)` | `data`: `{ linkId }`; the link leaves the list |

One write runs at a time; a second one asked meanwhile is answered `-1`. A link the service does not have any more (`-3`) leaves the list.

`stateOf(link)`, `historyOf(link)` (the oldest first, with the expiry the clock says), `urlOf(link)`, `linkGet(linkId)`, `refusalTextOf(result)` read one link or one answer.

**The clock.** The store keeps one timer, set to the next end of an active link: when it fires, `timeNow` moves and every observer draws the new states. No request is made. `tick()` reads the clock now; `dispose()` stops the timer; `watch()` starts it again (the components call it while they are shown).

**What is open** is `store.view` (`PublicLinkView`): `panelOpen()`, `issueOpen()`, `changeOpen(linkId)`, `detailOpen(linkId)`, `dialogClose()`. A host opens a dialog of the links from anywhere with them.

## The panel

`PublicLinkPanel`: the links of the target. A head (how many, and **Issue a link**), a line saying what the last change did, then a row a link: its state, what it gives, when it ends (with its zone) or `no end`, its note.

- **A click on a row copies the address of its link**, and the row says so for a moment. A revoked link opens nothing: its address is not copied, and the line says why.
- **The ⋯ of a row**, and a right click on it: **Details**, **Change…**, **Revoke**, **Forget**. What cannot be done is greyed out and says why.
- **Revoke is asked in the row**: Revoke or Cancel in the place of Copy. A click elsewhere, or Escape, withdraws the question. Forgetting a revoked link is not asked (nothing is lost); forgetting an expired one is; a link that still works is revoked first.
- **Issue a link** is greyed out at the limit of the service, and the line says why.

```text
store                  the links of the target (PublicLinkStore)
title                  the words of its head ("Public links"; '' for none)
targetLabel            what a link opens, as it stands in a sentence ("this document")
permissionFixedList    what the host says every link gives: [{ id, why }]
durationSecDefault     the validity a new link starts with, in seconds (0: no end)
isFill                 as high as its place gives, the rows scrolling inside (a dialog, a
                       panel of one height); otherwise as high as its rows
tableId                the id its table keeps its column widths under ("public-link")
says                   optional: one line of the host under the head, what holds for every link
                       of the target (who answers what a visitor writes, and when)
className
```

The panel asks for the links when nobody has (`status: idle`), and draws the dialogs below itself.

## The dialog

`PublicLinkDialog`: issuing a link, or changing one. The panel draws it; a host without a panel draws one and opens it by the view of the store.

- **What it gives**: a tile a permission, with its label and what it says. A permission the host fixes (`permissionFixedList`) is given by every link: its tile cannot be switched off, and says why.
- **Valid for**: one of the validities the service offers, or no end, as a state among them. Under it, when the link will end, with its zone. A link being changed starts at **As it is**.
- **Note**: one line.

What is filled is a **draft**: nothing is asked of the service before **Issue the link** or **Save**, which writes once; **Cancel** leaves everything as it was. Save is greyed out until something differs, and says so. A link just issued is shown in the same dialog, with its address and the button copying it.

```text
store, targetLabel, permissionFixedList, durationSecDefault      as the panel
```

## The details

`PublicLinkDetail`: one link in a dialog. Its address and its token (each with the button copying it), what it gives, when it ends, its note, when it was issued and last changed, its id, and the history of its states as a table, the latest first. Props: `store`.

## The button

`PublicLinkButton`: **Share**, for the bar of an app. The number on it is how many links of the target work now; a click opens the panel in a dialog.

```text
store                  the links of the target; the button asks for them, so its count is
                       there before the dialog is opened
label                  its word ("Share")
panelTitle             the title of the dialog ("Public links")
disabledReason         why the links cannot be opened now ('' when they can): the button is
                       greyed out and says it
targetLabel, permissionFixedList, durationSecDefault, says      handed to the panel
className
```

## The link api in memory

`publicLinkApiMemoryCreate(option)`: a link api that keeps its links in memory and answers the contract exactly (states by the clock, the history, the limit, the refusals). For a demonstration, for tests of a host, and for an app that keeps its links itself.

```js
const api = publicLinkApiMemoryCreate({
  permissionList: [{ id: 'read', label: 'Read', says: 'the document is shown' }],
  timeNowGet: () => Date.now(),      // the clock
  timeZone: '+09',                   // the zone of the times answered (the machine's)
  durationSec: { min: 60, max: 31622400, offerList: [3600, 86400, 604800, 2592000] },
  linkCountMax: 50,
  urlBuild: (token) => '',           // the address; without it url is ''
  idMake, tokenMake,                 // () -> a text (random, 0-9 a-z)
  rowList: [],                       // the rows it starts with
  onChange: (rowList) => {},         // told after every write: where an app keeps them
  delayMs: 0,                        // how long an answer takes
});
```

It answers the five functions, and `rowListGet()`: the rows as they are kept, which `rowList` takes back.

## The pure part

`public-link.js` has no React and no MobX; a host uses it wherever it reads a link: `publicLinkStateOf(link, timeNowMs)`, `publicLinkHistoryOf`, `publicLinkTimeMsOf(time)` and `publicLinkTimeTextOf(timeMs, timeZone)`, `publicLinkValidityListOf(durationSec)`, `publicLinkExpireOf(validityId)`, `publicLinkCountActive`, `publicLinkCountKept`, `publicLinkTimeNextGet`, `publicLinkIssueReasonGet`, `publicLinkRefusalTextGet`, `publicLinkPermissionListOf`, the words and tones of the states (`PUBLIC_LINK_STATE_WORD`, `PUBLIC_LINK_STATE_TONE`, `PUBLIC_LINK_WHY_WORD`), and the draft of the dialog (`publicLinkDraftOf`, `publicLinkDraftChangeOf`, …).

## Languages

`comp-mdx/word/`: every text a person reads of the package (a button, a title, a state, why something cannot be done) is written in English and goes through `publicLinkWord`. **The package chooses no language: the page that shows it says which one is shown**, and the package draws its words in it from a dictionary of its own (English as written, Japanese in `public-link-word-ja.js`).

```js
import { publicLinkLanguageSet } from '@react-doc-package/public-link/comp-mdx/word/public-link-word.js';
publicLinkLanguageSet(() => myLanguage.code);     // read when a text is drawn: a function reading an observable is followed
```

- A text a language does not hold is drawn as written, and `publicLinkWordMissingList()` says which were. `public-link-word.test.js` fails on a text of the sources without its Japanese, on a translation that lost a place of its text (`{count}`), and on an entry no source gives.
- `publicLinkWordSet((text, valueByName) => …)` is for a page that words the package itself, in place of the dictionaries.
- **What is said in words is said when it is read.** `issueReason`, the labels of `validityList`, `refusalTextOf(result)` and the functions of `public-link.js` answer in the language shown then. The tables of the code (`PUBLIC_LINK_STATE_WORD`, `PUBLIC_LINK_WHY_WORD`) stay as written, in English: a host that draws a state itself gives its word to `publicLinkWord`. What the store keeps of an answer (`message`, the line of the panel) is in the language shown when it was said.
- **What a service answered is not a word of the package**: the `message` of a refusal, the `label` and `says` of a permission are drawn as they come, and so is the note of the owner. So is what a host hands in (`targetLabel`, `says`, `label`, `panelTitle`, `title`, the `why` of `permissionFixedList`, the words of `refusalTextGet`), which the host says in its own language.
- The demonstration (`comp-mdx/demo/`) is written in English and stays so.

## Tests

```sh
# from main/frontend of react-doc
node --import tsx --import ./src/lib/node-test-register.js --test ../../package/public-link/comp-mdx/**/*.test.js
```

| file | what it holds to |
| --- | --- |
| `public-link.test.js` | the time text, the validities, the state by the clock, the history, counting, refusals in words, the draft |
| `public-link-api-memory.test.js` | the contract, rule by rule |
| `PublicLinkStore.test.js` | the store over the api in memory: reading, each write, refusals, a service out of reach, a link expiring in the page without a request, another target, the view |
| `public-link-word.test.js` | the words: every text of the sources has its Japanese, a translation keeps its places, no entry is unused or said twice, and what a list and a store say follows the language shown |

The components are checked in a browser on [the demonstration](./demo.md).

## Files

```text
doc-package.yaml, package.json          the package
.doc-page/                              its doc page: the entry, the source, the side panel
comp-mdx/link/public-link.js            pure: states, validities, counting, refusals, the draft
comp-mdx/link/public-link-api-memory.js the link api in memory
comp-mdx/link/PublicLinkStore.js        the links of one target (MobX)
comp-mdx/link/PublicLinkView.js         what is open: a menu, a dialog, a draft, what was copied
comp-mdx/link/PublicLinkPanel.jsx       the links, a row each
comp-mdx/link/PublicLinkDialog.jsx      issuing a link, changing one
comp-mdx/link/PublicLinkDetail.jsx      one link, with the history of its states
comp-mdx/link/PublicLinkButton.jsx      Share, for the bar of an app
comp-mdx/link/PublicLinkPopup.jsx       the dialog of the page as the links use it
comp-mdx/link/PublicLink.css            what only the links draw
comp-mdx/word/public-link-word.js       the words of the package: the language shown, a text in it
comp-mdx/word/public-link-word-ja.js    the Japanese dictionary
comp-mdx/demo/                          the demonstration: a block of a document
doc/README.md, doc/demo.md              this document, and the demonstration
```
