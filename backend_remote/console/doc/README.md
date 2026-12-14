<!-- The package remote-console: what the consoles of the remote backend of react-doc share, so that the console of a subsystem writes only what its service is. Parent document: @react-doc/backend_remote/README.md. It is used by the packages remote-code (../../code/doc/README.md) and remote-vault (../../vault/doc/README.md). -->

# remote-console: What the Consoles Share

Every subsystem of the [remote backend](../../README.md) has a **console**: what an account holds at the service, walked by its places, with the actions on it, as a block of a document and as a portal. The subsystems answer different contracts, and they answer them **the same way**: the same request rules, the same rule of who is served, the same shape of an action. So what a console does with that is written once, here, and the console of a subsystem is what is left: its routes, its resources, its places.

This package registers no component. A console imports its modules.

<!--renderComp=DiagramText-->
```text
 remote-code                remote-vault                 a console to come
 CodeApi   CodeStore        VaultApi   VaultStore
 its places, its dialogs    its places, its dialogs
        │                          │                            │
        └────────────┬─────────────┴────────────────────────────┘
                     ▼
 remote-console (comp-mdx/kit/)
   RemoteApi           one request of a contract
   RemoteConsoleStore  the service, who is served, the overview, the writes
   RemoteConsole       the frame: bar with the path, the note, the place
   RemoteAccess        why nothing is shown yet
   RemoteTable         the table of a place, the pieces of its cells
   RemotePlace         the head of a place, the place of the actions
   RemoteChain         the kinds of things a service holds, as a chain
   RemoteDialog        the menu, a dialog, one field, a question, a log
   RemoteStep          a questionnaire: one question a step, choices as cards
                     │
                     ▼
 the page: shared classes (main/frontend/src/css: console.css, fact.css,
 console-override.css, text.css), PanelPopup, DocMenu;
 react-comp-misc: FolderView; cloud-dev-vis: the path-based view
```

## The parts

| module | what it is | a console gives it |
| --- | --- | --- |
| `RemoteApi.js` | the client core: a route asked with the credential of the auth layer (none for a service whose status says it signs nobody in), the zone of the reader, the client instance where the service takes it; what a platform answers itself turned into `{ code, message, data }` by its http status | its routes, as a map (`remoteRouteMapBuild`) |
| `RemoteConsoleStore.js` | the state every console keeps: the status of the service, whether the session is served (and the one credential made anew before "no role" is said), the overview and its asking again while an action is open, what the last write was told, the reads a draw found missing, the dialog and the menu that are open, the widths of the tables | a class below it: what its service holds, what it read of a place, its writes |
| `RemoteConsole.jsx` | the frame: `RemoteConsole` (the bar with the path, the note, the place, or why nothing is shown), `RemoteConsoleBlock` (a box of one height in a document), `RemoteConsolePortal` (the whole window, the place in the address) | a `spec`: its store, its places as a tree of paths, what lies at a path, its menus and dialogs; where its service is reached, when its object does not name it (`remoteGet`) |
| `RemoteAccess.jsx` | who is served, said from the access rules of the status (`access.use`: a role, with or without MFA): the service not named, not reached, nobody signed in, no role of a rule held, no authenticator app, a session that did not pass MFA, each with the one thing to do | the word of its service |
| `RemoteTable.jsx` | `RemoteTable` (the table of the page, `DocTable`, filling its place, its columns resized and moved and kept in the store of the console, a click and a menu per row; `isFill` false: a short list as high as its rows, above the table of the place), and the pieces of a cell: `CellTwoLine`, `CellText`, `CellNumber`, `CellIcon`, `StatusBadge`, `Fact`, `FactGrid` | the columns and the rows |
| `RemotePlace.jsx` | `PlaceHead`, `SectionHead`, `SectionCard` (a part of a place drawn apart from the others: a box with its head on top, for a place of many parts), `AddButton`, `LinkButton`, and the actions: `ActionTable`, `PlaceActionList` | the words of its action kinds |
| `RemoteChain.jsx` | `RemoteChain`: the kinds of things a service holds as a chain at the top of its console, each kind a tile with how many the account holds, and between two tiles how one comes of the other. It follows the width of the console (a block of a document is narrower than a portal) | the kinds: an icon, a label, a count, what each is, the words to the next |
| `RemoteDialog.jsx` | `RemoteMenu` (the menu the store says is open), `RowMenuButton` (the ⋯ of a thing, in its head or its row), `RemotePopup` (a dialog in the size of a form, or of a log), `FieldForm` (one field), `ConfirmForm` (the question before a removal), `ActionLog` / `ActionLogPopup` | what a menu offers; what a form does |
| `RemoteStep.jsx` | `StepForm`: a questionnaire in a dialog, for something made through choices that decide what comes next: one question a step, a bar of the steps at its top saying how many there are and which one this is (a step passed is a way back), a body of one height so the dialog does not move, the last step saying what will be made, its button greyed with why while a step is not answered. `ChoiceCardList`: the choices of a question as cards (a title, a sentence, a line of facts), for choices that need a sentence each | its steps, the question of each, what the last step makes |
| `remote-format.js` | a size, a count, a duration, the access rules of a level in words (`accessRuleListText`, `accessRoleHeld`), a place read from its path | |

## Writing a console

<!--renderComp=DiagramText-->
```text
XApi.js       xApiCreate(option) =
                remoteRouteMapBuild(remoteApiCreate({ …option, word }), ROUTES)
XStore.js     class XStore extends RemoteConsoleStore
                constructor:
                  super({ consumer, apiCreate, metadataKey, actionLabelByKind })
                  storeObservableMake(this, XStore, { what a draw calls: false })
                resourceClear(), overviewApply(), actionResultPlaceGet()
XNav.js       xNavProviderBuild(store, name)
                -> { root, isFound, labelGet, childListGet }
XConsole.jsx  X_CONSOLE = { stateKey, metadataKey, word, nameDefault, storeMake,
                            navProviderBuild, Place, Overlay, remoteGet? }
the mode      <RemoteConsoleBlock spec={X_CONSOLE} {...props} />
the portal    <RemoteConsolePortal spec={X_CONSOLE} config barLeading barTrailing />
```

- **A console of a service a doc page relies on says where it is reached itself.** The service of a console is named by its object (`metadata.{metadataKey}`: `url`, `authProvider`), which is right for a console that manages a service. A console of an app whose doc page only relies on a service (the page names a service backend in its `service.yaml`, and the object knows nothing of where it runs) gives the spec `remoteGet({ stores, service }) -> { url, authProvider, missingText, authMissingText }` instead: the frame calls it while it draws, so it reads the stores of the page (the service layer) as a component does, and `missingText` is what is said while nothing is resolved ("this doc page names no service backend for …").
- **A store is a class below `RemoteConsoleStore`.** MobX's `makeAutoObservable` takes no class with a superclass, so each class of the chain says what it declares with `storeObservableMake(this, TheClass, annotation)`, which lists it as `makeAutoObservable` would. A method a component calls while it draws is annotated `false` there (a read inside an action is not tracked).
- **A place asks for what it lacks while it draws, and the read is done after the draw** (`readLater`, `readInto`): a place read once is kept by its key, and shown while it is read again.
- **A write is one request, then the overview read again** (`write`). A refusal is said on the note line of the console, or, asked from a dialog (`isQuiet`), beside the field that asked.
- **The look is the page's.** A console adds a stylesheet only for what no other console draws (the chain of the code console, the diagram of the vault console): the layout of a console, its table, its dialogs, a label with its value and the state of a thing are shared classes of the page ([shared styles](../../../main/doc_page_impl.md#shared-styles)).
- **The modules are imported by their path** (`../../../console/comp-mdx/kit/RemoteApi.js`), as the packages of one repository import each other ([imports between modules](../../../main/doc_page_impl_package.md#imports-between-modules)), and the package is named in `packageDependList` (`{ dir: ../console }`). So the client and the format helpers of a console run in a plain node test.

## Files

```text
doc-package.yaml              the package (no type, no component)
doc/README.md                 this document
comp-mdx/kit/                 the modules above, with the tests of the pure ones
                              (remote-format.test.js, RemoteApi.test.js)
```
