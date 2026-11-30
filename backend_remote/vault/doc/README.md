<!-- The vault service of the remote backend of react-doc: what it keeps (vaults, and in them doc pages and workspaces as root folders of files, with snapshots; templates and what is made of them), how those hold together, where a doc page is filed (in use, the archive, the trash), what a root is, the model read from it, the maintenance door, and the console and portal that manage it. Parent document: @react-doc/backend_remote/README.md. The wire contract is remote-vault-contract.md; the design of a backend on AWS is @react-doc/backend_remote/aws/remote-vault-aws.md. -->

# remote-vault: the Vault Service

A doc page lives on a desk as a folder: its documents, and beside them what the page keeps for it ([the doc page folder](../../../main/doc_page_impl_dir.md)). A development server reads and writes that folder. The **vault service** is where such folders are kept when a doc page lives in a cloud: it holds **vaults**, and in a vault **doc pages** and **workspaces**, each a folder of files the service keeps, reads and writes for whoever asks through its routes: a page, a server standing in for the development server, a script.

This package is the general side of it: the **contract** a backend answers ([remote-vault-contract.md](remote-vault-contract.md)) and the **portal** that works any backend answering it. A backend lives outside this repository (on AWS: `@aws_oa/_doc_page_vault`).

<!--renderComp=DiagramText-->
```text
 a desk               the vault service                  who reads and writes
┌────────────┐       ┌─────────────────────────────┐     ┌───────────────────┐
│ a doc page │ zip   │ vault                       │     │ the portal: shows │
│ folder     │ ────► │  ├ doc page   a root folder │ ◄─► │ them, starts the  │
│            │       │  ├ doc page   a root folder │     │ actions           │
│            │       │  ├ workspace  a root folder,│     ├───────────────────┤
│            │ ◄──── │  │            mounting doc  │ ◄─► │ a server, a page: │
│            │ zip   │  │            pages         │     │ files by path     │
└────────────┘       │  └ snapshot   one zip       │     ├───────────────────┤
                     └─────────────────────────────┘ ◄─► │ maintenance: the  │
                                                         │ same routes, at a │
                                                         │ door of its own   │
                                                         └───────────────────┘
```

## The concepts

- **A vault** is the top resource of an account: a place that holds doc pages, workspaces and snapshots. An account may have several. Nothing of one vault is seen from another.
- **The default vault** is the one vault every account has from the start: the service makes it the first time it serves the account, and it is never removed ([below](#the-default-vault)).
- **A doc page** (a remote doc page) is one **doc page folder**, kept by the vault: documents at its top, and `.doc-page/` with its entry, its yaml files and its managed folders, exactly as [the folder convention](../../../main/doc_page_impl_dir.md#layout) lays it out on a desk.
- **A workspace** is one **workspace folder**, kept the same way (`.doc-workspace/` with its workspace file, its keyboard map), and the **mounts** that say which doc pages it serves: doc pages of the same vault only, each under an alias, the first its main doc page. A workspace says what one deployment serves, so **a doc page may be mounted by several workspaces**: that is the usual case, not an exception.
- **The archive and the trash** are where a doc page is filed once it is no longer worked on. **Archived**, it is kept and read, and its files are not changed. **Trashed**, it is also mounted by no workspace, until it is restored or removed for good. Where a doc page is filed is kept as its history: every change, with its time and who made it.
- **A root** is what a doc page and a workspace have in common: [a folder of files with nothing above it](#a-root-is-a-folder). A file is named by its root and its path in it.
- **A snapshot** is the files of one root at one moment, kept as **one zip**. It is what a backup before a rewrite is, what a copy is made from, and what a person downloads.
- **The model** of a root is what it holds as react-doc understands it: its entry, its documents, its asset items, its frontend objects, and what of it does not work in a vault ([the model](#the-model-what-a-root-holds)).
- **A template** is a workspace with the doc pages it mounts, or one doc page, frozen so that accounts make their own of it; **an instance** is the roots an account made of one ([Templates](#templates)).
- **An action** is work that takes longer than a request: an import, a snapshot, a restore, a removal, a template frozen, an instance made. A request starts it and answers at once; the action then says how it goes, with its log.

Everything is kept **per account**: an account sees what it made, and nothing of another one, but a template its owner offers to it.

## What holds what

<!--renderComp=DiagramText-->
```text
vault ◄───── doc page ◄───── workspace       doc page, workspace ┄┄┄► snapshot
  held by      held by the workspaces              remembered,
  what it      that mount it                       not needed
  holds
```

- **A workspace holds the doc pages it mounts.** A mounted doc page is not removed and not moved to the trash; the workspace lets go of it first (or is removed, which frees what it mounted at once).
- **A doc page is held by every workspace that mounts it.** Several may, each with its own mount: one of them letting go, or being removed, leaves the mounts of the others as they are.
- **The archive holds nothing back.** An archived doc page keeps its mounts and may still be mounted: what a workspace serves may well be something nobody changes any more.
- **A vault holds its doc pages, workspaces and snapshots.** A vault that holds something is not removed.
- **A snapshot does not need its root.** Once taken it stands alone and only remembers what it was taken of. So a root is changed or removed at any time, and a snapshot is restored into its root, or into another one of the same kind, which makes a copy.

## Templates

What a template is, where the items of an instance are kept and who may make one is one document for the whole backend: [Templates and Instances](../../template/doc/README.md). What of it is the vault service's:

<!--renderComp=DiagramText-->
```text
the owner                                  whoever it is offered to
  workspace ──── template/create ───►  template        ◄── template/list (the catalogue)
  (and its doc      an action:          version 1, 2 …
   pages)           every root one      one zip per root
                    zip, at one                │ template/instantiate   an action
                    revision                   ▼
                                         workspace + doc pages in ITS vault,
                                         each saying "made of … version …"
```

- **A template is its owner's**: a row of that account, its versions below a prefix of their own. It stands beside the vaults, so the vault its source lay in may go.
- **The catalogue is the one thing accounts share here**: a pointer per template offered to others, in a partition that is no account's. The template is read where it is kept, by whoever the audience holds.
- **An instance is roots, and nothing else is kept of it.** A root says where it came from (`from`); how many instances an account holds is counted from its roots. So there is no record to keep in step, and removing a workspace is all it takes.
- **The model reads where the items are kept.** What is copied and what gets a space of its own is decided by the one module that knows the folder convention: it reads the storage points a root declares and the binds of its partitions, and writes the storage file of an instance ([the check](remote-vault-contract.md#what-a-version-holds-the-check)).
- **The service talks to no other.** It makes no space at a storage service and no deployment: an instance ends as files in a vault.

## The default vault

A person who has just made an account should not meet an empty place and a question ("make a vault first"). So **every account has a vault before it asks for one**: the vault service makes the default vault of an account the first time it serves it, whichever door the request came through.

<!--renderComp=DiagramText-->
```text
the first request of an account
  -> the service knows no default vault of it
       the account holds no vault     a vault is made:  My vault   (default)
       it holds vaults already        its oldest becomes the default
  -> the request is answered: the vault is there

from then on
  the default vault is renamed and noted like any vault     never removed (-2 default)
  a request that names no vault                             is about the default vault
```

- **It belongs to the vault service alone.** Nothing that makes accounts knows of vaults: no step of registering makes one, and an account issued by an admin, or one that existed before, gets its default vault the same way. So the rule holds whoever keeps the accounts.
- **Not removable, on purpose**: an account always has a place to put a doc page, and a page may open one vault without asking which. What it holds is removed like anything else.
- **One per account, made once**: which vault it is, is kept by the service and written on the condition that there is none yet, so two first requests at the same moment make one.
- The routes and the codes are in [the contract](remote-vault-contract.md#the-default-vault).

## A root is a folder

<!--renderComp=DiagramText-->
```text
a doc page (the root)                  a workspace (the root)
├── index.md                           └── .doc-workspace/
├── guide/install.md                       ├── workspace.yaml   title, config
├── image/dot.png                          └── hotkey.yaml
└── .doc-page/                         + its mounts, kept by the service:
    ├── entry.yaml                       guide -> doc page w6w4…  (the main one)
    ├── source.yaml  side-panel.yaml     notes -> doc page w6w5…
    ├── asset/…  object-frontend/…
    └── comp-mdx/…
```

- **Nothing lies above a root.** A path is relative to its root and never leaves it: there is no absolute path, and no folder beside the folder. What a doc page on a desk may do across folders (a source rule collecting a folder elsewhere, a package named by its path) it does not do in a vault; a doc page that tries is not refused, and [its model says so](#the-model-what-a-root-holds).
- **A folder is not kept.** It is there while a file lies below it, as the convention has it for the managed folders of a doc page ([made when first used](../../../main/doc_page_impl_dir.md#managed-folders-made-when-first-used)).
- **Every write is one change list**, applied whole or not at all, which raises the **revision** of the root: several files written, moved and removed together are one step, and a reader that kept the revision knows whether anything changed since. A write names the content it changes by its hash, so two writers never overwrite each other unseen ([the contract](remote-vault-contract.md#writing-one-change-list)).
- **The mounts of a workspace are not written in its workspace file.** On a desk `docPageList` names doc pages by their folders; a vault has no path from one root to another, so a mount names a doc page by its id, and the service keeps it. That is also what lets it hold a mounted doc page.

A server that stands in for the development server reads a workspace as that server reads one on a desk: `workspace/get` for the mounts (the aliases and the doc pages), then the files of each root by path.

## The model: what a root holds

A root is files to the service, and a doc page to react-doc. The **model** is the second reading: the service reads the files by the folder convention and says what they are. It runs nothing of the root.

| the model says | read from |
| --- | --- |
| the entry: title, home document, the packages it names | `.doc-page/entry.yaml` (found as react-doc finds it) |
| how many documents, other files, metadata files | the paths |
| the frontend objects: id, name, type, items, partitions | `.doc-page/object-frontend/{id}--{name}/object.yaml` and the head of each entry asset |
| the asset items, one by one | every `item.yaml` of `.doc-page/asset/` and of the `item/` folder of an object |
| the virtual roots of managed documents, the components, the service templates and instances | their folders and manifests |
| **the problems**: what does not work in a vault, each with its path | the entry and its source rules, the manifests |

- **It is the abstraction maintenance works through.** A run that rewrites the items of a doc page does not look for objects in a store: it asks the model which items there are and which two files each one is ([a maintenance run](#a-maintenance-run)).
- **It follows the convention.** When the folder convention of react-doc changes, the reader of the model changes with it, and its version is raised (`modelVersion` of the status).

## The maintenance door

The routes are answered at **two doors**:

| | the door of a page | the maintenance door |
| --- | --- | --- |
| who asks | a person signed in, holding the role, with MFA | whoever runs the backend: a script, an agent working for them |
| as which account | the account of the session | the account the request names |
| what | every route of the contract | the same, and the routes that are about the store itself (`/maintain/*`) |

Both doors lead to the same service, so maintenance acts **through the same model** as a page, with the same checks: a change list is still applied whole, a busy root is still busy, a limit still holds. Nothing in the design asks anybody to touch what a backend stores.

### A maintenance run

What an agent does when the format of an item changed with a version of react-doc:

<!--renderComp=DiagramText-->
```text
GET  /maintain/account/list              every account that holds something
for each account, as that account:
  GET  /overview                         its vaults and doc pages
  for each doc page:
    POST /snapshot/create                a way back, before anything is rewritten
    GET  /model/get                      what it holds; its problems
    GET  /model/item/list                its items: each with the paths and the
                                         hashes of its item.yaml and its head
    POST /file/read   { pathList }       the head versions, several at once
    … rewrite what was read …
    POST /file/change { changeList }     the new heads, each with the hash read
                                         as hashBase: applied whole, or not at all
```

## Typical work

<!--renderComp=DiagramText-->
```text
new vault                          -> made at once, empty
  new doc page                     -> made at once: an entry, a home document
    open it: its files, folder by folder
    click a file                   -> its text, read and changed in a dialog
    Import a zip                   -> action: a folder of a desk, put in its place
    Snapshot                       -> action: one zip of it as it is now
  new workspace                    -> made at once, with its workspace file
    mount a doc page, then another -> the first is its main doc page
later: Restore a snapshot          -> action: the doc page as it was
       Download a snapshot         -> a zip a desk opens
       Archive a doc page          -> kept and read, its files not changed
       Move it to the trash        -> once no workspace mounts it; then restored,
                                      or deleted for good
```

## The portal and the console

The **console** shows what an account holds at a vault service and starts the actions. It is one component in two places:

- the **portal Vault** of the object ([portals](../../../main/doc_page_impl_portal.md)): the console in the whole window, the place the reader is at kept in the address;
- the mode **console** of the object: the same console as a block of a document, a box of one height.

<!--renderComp=DiagramText-->
```text
┌ [▣ Vault] ← → ↑  ⌂ › Vaults › Main vault › Doc pages › Guide    [1 action] ⟳ ┐
├ what the last write was told                                                 ┤
│ the place: what it is, its facts, a table of what lies there                 │
└──────────────────────────────────────────────────────────────────────────────┘
```

- **The top place shows how the resources hold together** before any list is read: every vault a frame around what it holds, its workspaces drawn over its doc pages with a line down for every mount (the strong one to the main doc page), each doc page saying its files and its snapshots. An archived doc page is drawn muted, in its place; one in the trash is not drawn.
- **A place is a path**, walked by the path bar ([a path-based view](../../../package/cloud-dev-vis/doc/card-diagram-flexible-switch.md#a-path-based-view-anywhere)):

<!--renderComp=DiagramText-->
```text
/                                    what the account holds, drawn
/vault                               the vaults            /action  the actions
/template                            the templates: the account's own, those offered to it
/template/{templateId}               one template: what it holds, who may use it, its
                                     versions, what the account made of it
/vault/{vaultId}/doc-page            its doc pages   …/workspace   …/snapshot
/vault/{vaultId}/doc-page/{id}       one doc page: its facts, then its files
/vault/{vaultId}/doc-page/{id}/a/b   a folder of them
/vault/{vaultId}/workspace/{id}      one workspace: its mounts, then its files
/vault/{vaultId}/snapshot/{id}/a     one snapshot: a folder of its files
```

- **A doc page and a workspace show one of three things under their facts**: their files (one folder at a time: the folder is the place), their model (the entry, the parts counted, the frontend objects, the problems), their snapshots.
- **A click on a row does the main thing of the row**: enters a vault, a doc page, a folder; opens a file (its text read and changed in a dialog and saved with the hash it was read at, so a change made elsewhere meanwhile is said, not overwritten; bytes are offered as a download); opens the log of an action. The rest is in the menu of the row (its ⋯, and a right click): rename or move, remove, snapshot, restore, download.
- **The doc pages of a vault are listed by where they are filed**: those in use first, the archive and the trash one click away, each with its count. The menu of a doc page files it: Archive and Move to trash; Unarchive in the archive; Restore in the trash, which puts it back where it was filed before. A doc page is deleted for good from the trash only. An entry that cannot be chosen says why: for the trash, the workspaces that mount the doc page, by name.
- **A doc page says which workspaces mount it**, by name, in its row and among its facts: a click on one opens that workspace.
- **A doc page says where it is filed among its facts**, with the history of it one click away (every change: where, when, who). Archived or in the trash, a line under its facts says that its files are not changed, with the one button that undoes it; what would change its files is greyed and says why, and a snapshot of it is still taken.
- **The mounts of a workspace are edited where they stand**: a doc page in use of the vault added from a menu, the order changed, one taken out, an alias typed in its box. A doc page that was archived while mounted stays in its row, marked.
- **A doc page or a workspace made of a template says so among its facts**, with the version and the space each of its storage points was given; a click opens the template while it is there.
- **The templates are one click from the top**: a table of the account's own and of those offered to it, each with what it is for, who offers it and how many instances the account holds of how many it may. A click opens one; **Make my own** makes an instance in the default vault and opens it. A template that cannot be used now is greyed and says why (not frozen yet, as many instances as the account may hold).
- **A template shows what an instance gets before one is made**: its roots, and per partition whether its items are copied or it starts empty at a space of its own, with what would be in the way. Its owner sets who may use it and how many where those are shown, freezes a new version, and removes it; the menu of a workspace or a doc page has **Make a template…**, which shows the same check of that root first.
- **Forms open from the thing they are about**, as dialogs (the zip of an import with what `replace` and `merge` do, a name, the question before a removal). A new vault, doc page or workspace is made at once, with the next free name, and opened.
- **A folder larger than one change list takes is removed or moved in parts**, the note line saying how far it is; a folder within the limit is one change.
- **While an action is open the console asks the service again by itself**, so a row shows its work running and ending.
- **Who is served** is said before anything of an account is shown, as the console of the [code service](../../code/doc/README.md#who-is-served) says it: nobody signed in, the role missing, no authenticator app, a session older than the app.

What the consoles of the remote backend share (the client of a contract, who is served, the frame of a console, its table and dialogs) is the package [`remote-console`](../../console/doc/README.md), beside this one.

### A vault service in a doc page

A vault service is a **frontend object** of the type `remote-vault.service`. The object keeps nothing of the service: its entry says where the service is reached, and with which session.

```yaml
# the entry asset of the object
name: Vault
type: remote-vault.service
metadata:
  remoteVault:
    url: https://vault.example.com           # GET {url}/status says what it is
    authProvider: frontend:w6vm0oggqtz       # the auth provider whose session it is used with
```

`authProvider` names an [auth provider](../../../main/doc_page_impl_auth.md) of the page. It is left out for a service that asks for no account (one run on a person's own machine, whose status says `auth.kind: "none"`).

### On this machine

A backend can run on a desk without any cloud: `python3 local_serve.py --seed` in `@aws_oa/_doc_page_vault` serves the same service in memory at `http://127.0.0.1:45198`, with a vault of sample doc pages in it (`--page DIR` puts a doc page folder of the machine into it). The object of [the console on this machine](console.md) names that address, so this package served alone (`react-doc dev {this folder}`) shows a working console.

## Files

```text
doc-package.yaml, type.yaml         the package; the type remote-vault.service: its mode, its portal
doc/                                this document, the contract
comp-mdx/console/
  VaultApi.js                       the client of the contract: every route as a call
  VaultStore.js                     the state of a console: what the account holds, what was
                                    read of a place, the writes (a class below the kit's store)
  VaultNav.js                       the places as a tree of paths (for the path bar)
  VaultConsole.jsx                  what a vault console is, for the frame of the kit
  VaultPlaceTop.jsx                 the top (the vaults drawn), the vaults, one vault: its doc
                                    pages by where they are filed, who mounts each
  VaultMap.jsx, vault-map-layout.js the drawing of one vault: workspaces over doc pages
  VaultPlaceFolder.jsx              a doc page, a workspace, a snapshot: facts, mounts, files,
                                    model, snapshots
  VaultPlaceTemplate.jsx            the templates, one template: what an instance gets, who may
                                    use it, its versions, what the account made of it
  VaultDialog.jsx                   the menus and the dialogs (a file, an import, a name, where
                                    a doc page was filed)
  vault-format.js                   the words of the kinds and of the states of a doc page, a
                                    place read from its path
  RemoteVaultConsole.jsx            the mode console (a block of a document)
comp-mdx/portal/VaultPortal.jsx     the portal Vault
```

## What is left for later

In [TODO](../../../main/doc_page_impl_TODO.md#remote): a server that serves a workspace of a vault as the development server serves one on a desk (the editing routes of a page, over these files), the history of one file, a snapshot of a workspace together with the doc pages it mounts (what a deployment names), and being told of a change instead of asking.

**Another vault made the default one.** The default vault of an account is the one the service made (or found) first, and no request changes which it is. Choosing another needs one write that takes the mark from one vault and gives it to the other.
