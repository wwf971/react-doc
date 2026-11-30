<!-- The contract of the vault service: every request a backend answers, with its shapes and codes (vaults, doc pages and workspaces as roots, files, the model, snapshots, templates and the instances made of them, actions, the maintenance door). This document is the source of truth; a backend (on AWS: @aws_oa/_doc_page_vault) is written to answer it, and the client of the portal (comp-mdx/console/VaultApi.js) to ask it. Parent document: README.md, which says what the resources are. -->

# Contract of the Vault Service

A **vault service** keeps vaults, and in them doc pages and workspaces as root folders of files, with snapshots, for the accounts that may use it ([what they are](README.md#the-concepts)). This document says how a page, a server or a script talks to one. It names no platform: a backend on any platform answers it.

<!--renderComp=DiagramText-->
```text
a page, a server, a script              a vault service
  GET  {url}/status           ───────►  what it is, who may use it    no credential
  GET  {url}/overview         ───────►  everything the account holds  Authorization:
  GET  {url}/file/list        ───────►  the files of a root           Bearer {token}
  POST {url}/file/change      ───────►  one change list, applied whole
  POST {url}/snapshot/create  ───────►  the start of an action
                              ◄───────  { code, message, data }
```

## Requests

The rules of every service of the remote backend ([what the subsystems share](../../README.md#what-the-subsystems-share)), as the [code contract](../../code/doc/remote-code-contract.md#requests) states them:

- **A request** is `GET {url}{route}?key=value` or `POST {url}{route}` with a json mapping as its body. A route never has a variable part: what it is about is an argument.
- **Every answer** is one json object `{ code, message, data }` and nothing else at its top level. `code` is 0 when done and negative otherwise; `message` and `data` may be left out.
- **Who asks** is said by `Authorization: Bearer {token}`, on every route but `/status`. A service whose status says `auth.kind: "none"` takes requests without one.
- **Which running page asks** may be said by the header its status names (`clientInstanceHeader`, [client instance](../../../main/doc_page_impl_client_instance.md)); the service keeps it as the actor of an action.
- **A page of another origin may ask** (CORS: any origin, `GET`, `POST`, the headers `authorization`, `content-type` and the client instance header; no cookie).
- **Times** are texts of the project's format, `20261129_04044312+09`. A request names its zone with `timeZone: "+09"` (`+00` when absent).
- **Ids** are short texts of `0-9a-z`, made by the service. No request names an id for something new.

| code | means | http | `data` |
| --- | --- | --- | --- |
| `0` | done | 200 | what the route answers |
| `-1` | the request is wrong (an argument missing or out of its form, a path that is none) | 400 | |
| `-2` | not now | 409 | `reason`: `unversioned` (a push would replace what a doc page holds beyond its latest version: `version`, `revision`), `unchanged` (a doc page holds its latest version as it is: nothing to freeze), `latest` (the latest version of a doc page is not removed), `default` (the default vault of an account is not removed), `busy` (an action holds the root: `actionId`), `changed` (a `hashBase` or a `revisionBase` no longer holds: `path`, `hash`, `revision`), `exists` (`path`, `hash`), `held` (what holds it), `removing`, `archived` and `trashed` (the doc page is filed away, so its files are not changed; `trashed` also when a workspace is asked to mount it: `docPageIdList`), `notFrozen` (a template that has no version yet) |
| `-3` | no such thing, or no such route | 404 | |
| `-7` | not signed in, or a session the service does not serve | 401 | `reason` when there is one |
| `-8` | signed in, and not allowed | 403 | `reason` |
| `-10` | over a limit | 413, 429 | `limit`: the name of the limit (`instanceCountMax`: as many instances of a template as the account may hold, with `instanceCount`, `instanceCountMax`) |

A failure of the service itself is `-1` with http 500. What a platform answers before the service runs (a gateway refusing a token with 401, a rate limit with 429) has its own shape: a client reads it by its http status, as `-7` and `-10`.

## Who is served

The rule of every service of the backend, as the [code contract](../../code/doc/remote-code-contract.md#who-is-served) states it: the status says the access rules (`access.use`: a role, with or without MFA), which a deployment sets in [its shared config](../../config/doc/README.md#access); every route but `/status` applies them at every request.

<!--renderComp=DiagramText-->
```text
a request with a token
  -> the account holds the role of no rule             -8  roleRequired
  -> the account is disabled                           -8  accountDisabled
  -> every rule its roles satisfy asks MFA, and
       the account has no second factor                -8  mfaSetupRequired
       the session did not pass it                     -7  mfaSignInRequired
  -> else served, as that account
```

A vault service is usually served to an account that keeps its own vaults as it is, and to whoever runs the backend with MFA.

**A program asks with a key** of an account, at the paths below `/k/` (`POST {url}/k/version/push`, `Authorization: Key rdk_…`): [the key door](../../key/doc/README.md). A key is served by the same rules (the roles the account holds now; where they ask MFA, the session that made the key had passed it), and answers only the routes its grants open. The keys a vault service gives:

| permission | opens | names |
| --- | --- | --- |
| `version.push` | `version/push`, `version/list`, `version/get`, `doc-page/get` of what it names; `upload/begin`; `action/get` of the actions the key started | `vaultId`, and `docPageId` (left out: every doc page of the vault) |

**An account sees its own things only.** No route of this door takes a user id; an id of another account is "no such thing" (`-3`). The one thing of another account that is answered is a [template](#templates) offered to the account that asks.

## The service

```text
GET /status       { service: "react-doc-vault", contractVersion: 1,
                    auth: { kind, … },              who signs people in ("none": nobody)
                    access: { use, system },        the rules above, as they hold now
                    limit: { … },                   see Limits
                    modelVersion,                   the version of what reads a model now
                    rootKindList: [{ id, label }],  docPage, workspace
                    docPageStateList: [{ id, label }],   active, archived, trashed
                    importModeList: [mode],         replace, merge
                    templateAudienceList: [{ id, label }],   owner, account, member
                    clientInstanceHeader }
GET /account      { account }
GET /overview     { account, vaultList, docPageList, workspaceList, snapshotList,
                    templateList,                   its own templates, then those offered to it
                    actionList,                     the latest actions
                    actionOpenCount }               how many are queued or running

account = { userId, userName,
            vaultIdDefault,                 the default vault of the account
            vaultCount, docPageCount, workspaceCount, snapshotCount,
            templateCount,                  the templates it holds
            instanceCount,                  the instances it made of templates, its own or another's
            fileCount, size }
```

`/overview` is everything of the account at once **but its files**: what a console opens with, and asks again while `actionOpenCount` is above 0. Every doc page, workspace and snapshot says its `vaultId`.

## Vaults

```text
GET  /vault/list                          { vaultList }
GET  /vault/get        ?vaultId           { vault, docPageList, workspaceList, snapshotList }
POST /vault/create     { name?, note? }               { vault }
POST /vault/meta/set   { vaultId, name?, note? }      { vault }
POST /vault/delete     { vaultId }                    {}

vault = { vaultId, name, note,
          isDefault,                       the default vault of the account
          docPageCount,                    every doc page it holds, whatever its state
          docPageArchivedCount, docPageTrashedCount,     how many of them are archived, trashed
          workspaceCount, snapshotCount, fileCount, size, timeCreated, timeUpdated }
```

- **`vault/create`** makes an empty vault at once; without a name it gets the next free one (`Vault`, `Vault 2`).
- **`vault/delete`** is `-2` (`held`, with `docPageCount`, `workspaceCount`, `snapshotCount`) while the vault holds anything: what it holds goes first.

### The default vault

**Every account has one vault from the start, which is never removed.**

- **It is made by the service**, the first time it serves the account (at any door), not by a request: the first `overview` of a new account lists it. Its name is the backend's choice (`My vault`).
- **`isDefault`** marks it among the vaults of the account, and `account.vaultIdDefault` names it.
- **`vault/delete` of it is `-2`** (`reason: "default"`), whatever it holds. Its name and note are changed like those of any vault.
- **A request that names no vault is about it**: `vaultId` left out of a route that takes one (`doc-page/create`, `workspace/list`, a file route, a snapshot route) means the default vault. So a script, or a page that shows one vault only, need not know its id.
- **An account that held vaults before** (a backend from before default vaults): the oldest of them becomes the default, and none is made.
- **It counts** as a vault of the account (`vaultCount`, the limit `vaultCountMax`).
- Which vault is the default is not changed by a request ([what is left](README.md#what-is-left-for-later)).

## Doc pages and workspaces

A doc page and a workspace are each **a root**: a folder of files kept by the vault ([roots](README.md#a-root-is-a-folder)). The two kinds share one id space within a vault, so a file route names its root by one argument, `rootId`: a `docPageId` or a `workspaceId`.

```text
GET  /doc-page/list      ?vaultId                     { docPageList }
GET  /doc-page/get       ?vaultId&docPageId           { docPage }
POST /doc-page/create    { vaultId, name?, note?, alias?, scaffold? }   { docPage }
POST /doc-page/meta/set  { vaultId, docPageId, name?, note? }           { docPage }
POST /doc-page/state/set { vaultId, docPageId, state }                  { docPage }
POST /doc-page/delete    { vaultId, docPageId }       { action }        action rootRemove

GET  /workspace/list     ?vaultId                     { workspaceList }
GET  /workspace/get      ?vaultId&workspaceId         { workspace }
POST /workspace/create   { vaultId, name?, note?, scaffold? }           { workspace }
POST /workspace/meta/set { vaultId, workspaceId, name?, note? }         { workspace }
POST /workspace/mount/set { vaultId, workspaceId, mountList, revisionBase? }   { workspace }
POST /workspace/delete   { vaultId, workspaceId }     { action }        action rootRemove

root      = { vaultId, name, note, status: "ready" | "removing",
              revision,                    raised by every change of its files
              fileCount, size, actionIdActive,
              from: from | null,           the template it was made of, when it was (Templates)
              timeCreated, timeUpdated }
docPage   = root & { docPageId,
                     mountCount,           how many workspaces mount it
                     version: { last,      its latest version (0: none yet)
                                at,        the version it holds now, file by file (0: it holds what no version holds)
                                isChanged },   changed since its latest version (or since it was made)
                     state: "active" | "archived" | "trashed",
                     stateHistory: [{ state, time, actor: { userId, clientInstanceId } }] }
                                           newest last, at most 50 kept
workspace = root & { workspaceId, mountRevision,
                     mountList: [{ alias, docPageId, docPageName, isMain }] }
```

- **`create`** makes the root at once. `scaffold: "page"` (the default) writes the files a doc page or a workspace starts with, as `react-doc init` does: an entry naming its source rules and its side panel, and a home document; for a workspace, its workspace file. `scaffold: "empty"` writes nothing, for an import to fill. `alias`: the word the doc page is named by in its own links (`~alias/…`); without it, one made of its name.
- **A name is free** (any language, any length up to 200); without one a root gets the next free one (`Doc page`, `Doc page 2`). A name is never part of where something is kept.
- **`workspace/mount/set`** gives the doc pages the workspace mounts, in their order: each a doc page **of the same vault**, under an `alias` unique in the workspace (one word); the first is its main doc page. `revisionBase`: the `mountRevision` the caller changed; another one meanwhile is `-2` (`changed`).
- **A doc page may be mounted by any number of workspaces of its vault**, once by each, under the alias that workspace gives it. A workspace says what one deployment serves, so one doc page in several workspaces is the usual case. `mountCount` counts them.
- **A mounted doc page is held**: `doc-page/delete` and a move to the trash are `-2` (`held`, with `workspaceIdList`: every workspace that mounts it) while a workspace mounts it.
- **A root is removed by an action**: its files, then itself. Its row says `removing` at once, and a workspace frees what it mounted at once.
- **A root does one thing at a time**: while an action works on it (`actionIdActive`), a change of its files and a second action are `-2` (`busy`).

### Where a doc page is filed

`status` says whether a root is being removed. `state` says where a doc page is filed: among the doc pages in use, in the archive, or in the trash. A workspace has no state.

| `state` | its files | its mounts |
| --- | --- | --- |
| `active` | read and changed | any number of workspaces |
| `archived` | read, not changed | those it has stay, and it may still be mounted |
| `trashed` | read, not changed | none, and it is not mounted |

- **A new doc page is `active`**, and its history has its first entry.
- **`doc-page/state/set`** files a doc page: `state` is `active`, `archived` or `trashed`. The state it already has changes nothing and answers the doc page. While the doc page is being removed (`removing`) or an action works on it (`busy`), it is `-2`, and so is a change that another one overtook (`changed`).
- **The state is kept as its history** (`stateHistory`): every change with its time and who made it (the account, and the running page when the request named one), the newest last. `state` is what the last entry says. The service keeps the latest 50 entries.
- **`archived`: kept as it is.** Its files are not changed: `file/change`, `file/import` and `snapshot/restore` into it are `-2` (`archived`). What reads it stays: its files, its model, a snapshot taken of it, a download. So do its name and note (`doc-page/meta/set`). Its mounts stay, and it may still be mounted: an archived doc page that a workspace still serves is in order.
- **`trashed`: on its way out.** A doc page is moved to the trash only when no workspace mounts it (`-2` `held`, with `workspaceIdList`). In the trash its files are not changed (`-2` `trashed`), and no workspace mounts it: `workspace/mount/set` naming it is `-2` (`trashed`, with `docPageIdList`). It is still read. It is restored by setting it `active` or `archived`.
- **`doc-page/delete` removes a doc page for good, from any state.** The trash is no step a removal needs: a script removes a doc page at once.
- **A doc page counts whatever its state**: in `docPageCount` of its vault and of the account, and for the limit `docPageCountMax`.

## Files

A file is named by its **path** in its root: segments joined by `/`, no segment `""`, `.` or `..`, no `\`, no leading or trailing `/`, at most 1000 bytes. Nothing lies above a root. **A folder is not kept**: it is there while a file lies below it, so a path is a file or a folder, never both.

```text
GET  /file/list    ?vaultId&rootId&path?&isDeep?      { rootId, path, revision, itemList | fileList }
GET  /file/get     ?vaultId&rootId&path&content?      { file & content, revision }
POST /file/read    { vaultId, rootId, pathList, content? }   { rootId, revision, fileList }
POST /file/url     { vaultId, rootId, path }          { url, fileName, size, expireSec }
POST /file/change  { vaultId, rootId, changeList, revisionBase? }
                                                      { rootId, revision, fileList, removedCount }
POST /file/import  { vaultId, rootId, uploadId, mode? }       { action }   action fileImport
POST /upload/begin { size, contentType? }             { uploadId, url, method, headerMap, size, expireSec }

file    = { path, size, hash, contentType,
            revision,                     the revision of the root that wrote it
            timeUpdated }
item    = { name, kind: "dir", size, fileCount }      a folder: the files below it, and their size
        | file & { name, kind: "file" }
content = { text }              its bytes are text (utf-8)
        | { dataBase64 }        they are not
        | { url }               it is larger than travels inline: an address to read it from
change  = { op: "write", path, text | dataBase64 | uploadId, hashBase?, contentType? }
        | { op: "delete", path, hashBase? }           a file, or a folder with what lies below
        | { op: "move", from, to }                    a file, or a folder with what lies below
```

### Reading

- **`file/list`** answers the folders and files directly below `path` (`""`: the root), folders first; with `isDeep=true`, every file below `path` (`fileList`), which is what a sync and a server read. A folder with no file below it is `-3`.
- **`hash`** is the SHA-256 of the bytes of a file, in hex: two files of one hash hold the same, and a write names what it changes by it.
- **`content`** of a read: `inline` (the default), `url`, or `none` (what the file is, without what it holds). A file up to `fileInlineMax` is answered inline; a larger one as a `url`, valid for a while. `file/read` answers several files in the order asked, inline up to `readInlineMax` in all, then as urls; a path with no file is `{ path, isMissing: true }`.

### Writing: one change list

**Every write of the files of a root is one `file/change`**: a list of changes applied **whole or not at all**, as one step that raises the `revision` of the root by one.

- **`write`** brings the bytes of a file as `text`, as `dataBase64` (both up to `fileInlineMax`), or as an `uploadId` (below). `hashBase` says what the caller changes: absent, the file is written whatever is there; `""`, it must not be there (`-2` `exists`); a hash, the file must still hold that (`-2` `changed`, with the `hash` it has now). A write of the bytes a file already holds changes nothing.
- **`delete`** and **`move`** take a file, or a folder with every file below it. A move onto a path that is there is `-2` (`exists`).
- **A change that cannot be applied refuses the whole list**: a file that is not there (`-3`), a path that would be a file and a folder (`-2` `exists`, or `-1` within one list), two changes touching one path (`-1`).
- **`revisionBase`** asks more: the root must still be at that revision (`-2` `changed`, with the `revision` it is at). A caller that read a whole root and writes what it derived from it names it.
- **One list touches at most `changeFileCountMax` files** (`-10`): a larger change is sent in parts, or as an import.
- **A doc page that is archived or trashed takes no change** (`-2` `archived`, `trashed`), by a change list, an import or a restore ([where a doc page is filed](#where-a-doc-page-is-filed)).

### Uploads and imports

- **`upload/begin`** answers an address a caller sends bytes to (`method`, `url`, the headers of `headerMap`), for `expireSec` seconds and for exactly `size` bytes of that type. What is sent is named by its `uploadId`: by a `write` of a change list (a file larger than travels inline), or by `file/import`. An upload nothing took in is removed by the service after a while.
- **`file/import`** writes the files of a zip into a root, by an action. The zip holds a folder as a desk has it: every file at its path. When all its files lie in one top folder, the paths are read from below it, and what a desk adds beside the files (`__MACOSX/`, `.DS_Store`) is left out. `mode: "replace"` (the default): the root then holds what the zip holds, and nothing else; `"merge"`: the files of the zip over what it has. The result of its action is `{ rootId, revision, fileCount, size, writtenCount, skippedCount }`.

## The model

What a root holds, read by the folder convention of react-doc ([the model](README.md#the-model-what-a-root-holds)).

```text
GET /model/get        ?vaultId&rootId&version?        { rootId, kind, revision, version?, model }
GET /model/item/list  ?vaultId&rootId&objectId?&pathPrefix?
                                                      { rootId, revision, itemList, problemList }

model (a doc page) = { modelVersion, kind: "docPage",
    entry: { path, title, titleShort, homeDoc, packageList: [{ name } | { dir }] } | null,
    countByPart: { document, file, meta, assetItem, objectFrontend, objectItem, managedRoot,
                   managedDoc, component, serviceTemplate, serviceInstance, docPageInner },
    objectFrontendList: [{ objectId, name, type, dirName, path, entryItemId, itemCount,
                           partitionList: [{ name, isBound }] }],
    managedRootList: [{ rootId, alias, path, docCount }],
    docPageInnerList: [path],
    problemList: [{ path, message }] }
model (a workspace) = { modelVersion, kind: "workspace",
    workspaceFile: { path, title, packageList } | null,
    countByPart: { file, meta },
    problemList }
item = { itemId, name, contentType, fileExt, lang, owner: { ref, role },
         objectId, partition, versionIdHead, versionCount, isDeleted, isLocked,
         path,                         its folder
         metaPath, metaHash,           its item.yaml
         headPath, headHash, headSize } its head version
```

- **`problemList`** says what of the root does not work in a vault, each with its path: a folder without an entry, a manifest that cannot be read, and **what reaches outside the folder** (a source rule collecting a folder above the root or an absolute path, a package named by its folder instead of its name, a `docPageList` in a workspace file). Nothing is refused for it on the way in: a root is files.
- **`model/item/list`** answers the asset items of a doc page lying in its convention folders (`.doc-page/asset/`, the `item/` folder of every frontend object), each with the two files that are read and rewritten to change it, and their hashes. `objectId`, `pathPrefix`: fewer of them; more than `itemListCountMax` at once is `-10`.
- **A model is read at a revision**: a root that did not change answers the same.
- **`version`**: the model of a [version](#versions) of a doc page, read from its zip: what a deployment that names that version will build.

## Snapshots

```text
GET  /snapshot/list      ?vaultId&rootId?             { snapshotList }
GET  /snapshot/get       ?vaultId&snapshotId          { snapshot }
POST /snapshot/create    { vaultId, rootId, note? }           { action }   action snapshotCreate
POST /snapshot/restore   { vaultId, snapshotId, rootId? }     { action }   action snapshotRestore
POST /snapshot/meta/set  { vaultId, snapshotId, note? }       { snapshot }
POST /snapshot/delete    { vaultId, snapshotId }              {}
POST /snapshot/url       { vaultId, snapshotId }      { url, fileName, size, expireSec }
GET  /snapshot/file/list ?vaultId&snapshotId&path?    { snapshotId, path, itemList }

snapshot = { snapshotId, vaultId, note,
             source: { rootId, kind, name, revision, mountList? },
             fileCount, size, zipSize, isSourceThere, timeCreated }
```

- **`snapshot/create`** keeps the files of a root as they are at one moment, as one zip of them (each at its path) with their list: by an action, which holds the root meanwhile. Its `result` is `{ snapshotId, rootId, fileCount, size, zipSize }`.
- **`source` is a memory, not a link**: the root may change or be removed, and the snapshot stays whole (`isSourceThere` says whether it is still there).
- **`snapshot/restore`** makes a root hold what the snapshot holds, and nothing else: the root named by `rootId` (of the kind the snapshot is of), or without it the root it was taken of (`-3` when that one is gone). Restored into another doc page, a snapshot is a copy.
- **`snapshot/url`** answers where the zip is downloaded from: a folder a desk opens, and what `file/import` takes.
- **`snapshot/delete`** is `-2` (`busy`) while an action restores from it.

## Versions

A version is **the files of a doc page frozen, numbered by the doc page**: 1, 2, 3, never rewritten ([what versions are for](../../version/doc/README.md)). A desk pushes the next one; a deployment builds one.

```text
GET  /version/list      ?vaultId&docPageId                    { docPage, versionList }     the newest first
GET  /version/get       ?vaultId&docPageId&version            { version }
POST /version/create    { vaultId, docPageId, note? }                     { action }   action versionFreeze
POST /version/push      { vaultId, docPageId, uploadId, note?, origin?, versionBase?, isForced? }
                                                                          { action }   action versionPush
POST /version/meta/set  { vaultId, docPageId, version, note }             { version }
POST /version/delete    { vaultId, docPageId, version }                   {}
POST /version/url       { vaultId, docPageId, version }   { url, fileName, size, expireSec }
GET  /version/file/list ?vaultId&docPageId&version&path?   { docPageId, version, path, itemList }

version = { vaultId, docPageId, version, note,
            origin: { kind: "cli" | "console" | "maintain",     the door it came through
                      tool?: { name, version },                 what pushed it, as it said
                      git?: { commit, branch, isDirty } },      the commit of the desk folder, as it said
            actor: { userId, clientInstanceId, keyId? },
            revision,                    the revision of the doc page it was frozen at
            fileCount, size, zipSize, hash,     hash: sha256 of its zip
            isLatest, timeCreated }
```

- **`version/create`** freezes what the doc page holds now as its next version, by an action that holds it. A doc page that holds its latest version as it is has nothing to freeze (`-2` `unchanged`). An archived doc page is frozen too; one in the trash is not.
- **`version/push`** takes a zip a desk sent (`upload/begin`, then a PUT): the doc page then holds what the zip holds, and nothing else (a top folder all files share and what a desk adds are left out, as for an import), and that is frozen as the next version. Its result says the version; `isSame: true` when the files are those of the latest version, file by file: no version is made, and the doc page is at that version again.
- **A push does not overwrite what no version holds.** A doc page changed in the vault since its latest version (`version.isChanged`) refuses it (`-2` `unversioned`), unless `isForced`: what it held is then in no version (freeze one first to keep it). A new doc page holds nothing of anybody's: its first push is not refused. `versionBase`: the version the pusher took for the latest; another one is `-2` `changed` (somebody pushed meanwhile).
- **`origin` is what the pusher says of where the files came from**, kept as said, never decided by; its `kind` is the door: `cli` for a key, `maintain`, else `console`.
- **A version is read, never changed**: its note is the one thing `version/meta/set` changes. **The latest version is not removed** (`-2` `latest`); an older one is, with its zip. A deployment that names a removed version says so at its check. **Versions go with their doc page**: removing it removes them.
- **A template says the version** each doc page was frozen at (`rootList[].docPageVersion`, 0 when it held what no version holds).

## Templates

A template is **a root frozen so that accounts make their own of it**: a workspace with the doc pages it mounts, or one doc page ([what it is](../../template/doc/README.md)). An instance is the roots an account made of one.

```text
GET  /template/list                                  { templateList }
GET  /template/get         ?templateId               { template, instanceList }
GET  /template/check       ?vaultId&rootId           { check }
POST /template/create      { vaultId, rootId, name?, says?, note? }     { template, action }   action templateFreeze
POST /template/version/create { templateId, vaultId?, rootId?, note? }  { template, action }   action templateFreeze
POST /template/meta/set    { templateId, name?, says?, note? }          { template }
POST /template/access/set  { templateId, use: { audience, memberList?, roleList?, instanceCountMax? } }
                                                                        { template }
POST /template/delete      { templateId }                               {}
POST /template/instantiate { templateId, version?, vaultId?, name?, note? }
                                         { instance, workspace | docPage, action }   action templateInstantiate
GET  /instance/list        ?templateId?              { instanceList }

template = { templateId, name,
             says,                        one line of what it is for
             note,                        its owner's alone
             kind: "workspace" | "docPage",
             owner: { userId, userName }, isOwn,
             source: { vaultId, rootId, kind, name } | null,     what it was frozen of last (its owner's alone)
             version,                     its head; 0: not frozen yet
             versionList: [version],      its owner: those it keeps; another account: the head
             actionIdActive,
             access: { use: { audience, memberList, roleList, instanceCountMax },
                       useHistory: [{ audience, time, actor }] },
             usage: { isAllowed, reason,              what the account that asks may, and holds
                      instanceCount, instanceCountMax },
             timeCreated, timeUpdated }
version  = { version, note, time,
             rootList: [{ index, key, kind, name, alias, revision, fileCount, size, zipSize }],
             fileCount, size, zipSize, check }
check    = { rootList,                    as above, without zipSize (template/check: what would be frozen)
             pointList: [{ rootKey, path, id, type, place: "local" | "remote", label,
                           space, url, authProvider, fate: "" | "ownSpace" }],
             partitionList: [{ rootKey, objectId, objectName, objectType, partition, path,
                               storagePoint, storageType, place, itemCount, fileCount,
                               fate: "copied" | "ownSpace" }],
             problemList: [{ rootKey, path, message }],
             copiedItemCount, ownSpaceCount }
from     = { templateId, templateName, ownerId, ownerName, version,
             instanceId,                  the main root of what was made: its own id, for that root
             rootIndex, alias, time,
             storageList?: [{ rootId, path, pointId, typeId, space, spaceTemplate }] }     the main root only
instance = { instanceId, vaultId, kind, rootId, name, status, actionIdActive, from,
             docPageList: [{ docPageId, name, alias }], timeCreated }
```

### Making a template

- **`template/create`** makes a template of a root of the account: a workspace, or a doc page. The template is there at once, named after its root unless given a name, and its first version is frozen by an action. Until that ends its `version` is 0, and no instance is made of it (`-2` `notFrozen`).
- **A version is every root as one zip of its files**: the root itself, and for a workspace each doc page it mounts, in the order of its mounts, with the alias it is mounted under. `rootList[0]` is the main root; `key` is the word a root is called by in a check (`workspace`, an alias, or `page`).
- **Every root is frozen at one revision.** One that changes while it is read is read again; one that keeps changing fails the action, and nothing is kept of that version.
- **`template/version/create`** freezes a new version: of the root named, or without one of the root the template was frozen of last (`-3` when that is gone). It becomes the head. A template keeps its latest `templateVersionKeepMax` versions; the oldest go with their zips.
- **`source` is a memory, not a link**: the root may change or be removed, and the template stays whole.
- **`template/delete`** removes a template with its versions. What was made of it stays as it is.

### What a version holds: the check

`template/check` reads a root as it is now and says what a template of it would hold; a frozen version keeps the check of what was frozen. It is about **where the items are kept** ([the rules](../../template/doc/README.md#where-the-items-of-an-instance-are-kept)):

| `fate` | of | means |
| --- | --- | --- |
| `copied` | a partition held by a local storage type (`file-tree`, `file-pack`) | its items are files of the root: every instance gets them as they were frozen. `itemCount` says how many |
| `ownSpace` | a partition bound to a point of another type (a remote one) | the template holds nothing of it but its bind. In an instance it is bound to the same point, which has a space of that instance: it starts empty |
| `ownSpace` | a storage point of a remote type | written, in an instance, with a space of that instance |

- **A storage type that is not `file-tree` or `file-pack` is taken as remote.** A type of a package is one ([storage types of a package](../../../main/doc_page_impl_asset_storage.md#storage-types-of-a-package)), and the service knows no package.
- **`problemList`** says what an instance could not use: a remote point that does not say where it is reached, a partition bound to a point nothing of the template declares (the points of a doc page, and of the workspace for every doc page), a partition written by another type than its point is of. A problem stops nothing.

### Who may use it

- **A new template is its owner's alone** (`audience: "owner"`).
- **`template/access/set`** gives the whole of `use`: `audience` is `owner`, `account` (every account the service serves) or `member` (an account whose user name, email or user id is in `memberList`, or which holds a role of `roleList`); `instanceCountMax` is how many instances one account may hold at a time. A list left out stays as it is. Every change of the audience is kept (`useHistory`).
- **An audience beyond `owner` asks for the level `system`** of the access rules (`-8` `roleRequired` with `level: "system"`, or the MFA answers of that level): it changes what other accounts find.
- **A template offered to others is in the catalogue**: `template/list` answers the templates of the account, then those of other accounts it may use. One it may not use is not listed, and `-3` by its id. Of a template of another account, an account is answered what it needs to make an instance: not its note, not its source, not who else is listed, no version but the head.
- **An allowance of the account comes over the template** ([who may, and how many](../../template/doc/README.md#who-may-and-how-many)): `usage.isAllowed` and `usage.instanceCountMax` are what holds for the account that asks.
- **`usage.instanceCount`** is counted from the roots of the account: its roots of the kind of the template that say they were made of it. Nothing else is kept, so a removed instance counts no more.

### Making an instance

- **`template/instantiate`** makes the roots of one version in a vault of the account (`vaultId` left out: its default vault): the head, or for its owner a version it keeps. The main root is made at once, named after the template unless given a name, and **held by the action** that fills it; the answer carries it (`workspace` or `docPage`).
- **Refused before anything is made**: a template that is not offered to the account (`-3`), one without a version (`-2` `notFrozen`), as many instances as the account may hold (`-10` `instanceCountMax`), no room in the vault (`-10` `workspaceCountMax`, `docPageCountMax`).
- **The action** makes every other root of the version (the doc pages of a workspace, each named after the doc page it was frozen of), fills each from its zip, and mounts the doc pages under the aliases of the template. Its `result` is `{ instanceId, rootId, kind, templateId, version, docPageIdList, storageList }`.
- **Every remote storage point of an instance is written with a space of its own**: `config.space` of the point becomes the space the template said (its `space`, else its id) and the id of the instance, `{space}-{instanceId}`. The file is otherwise as the template has it (its comment lines at the top are kept), and no other file is changed. `storageList` of the main root says which space each point was given.
- **An instance that cannot be made leaves nothing**: what the action made is removed, and the action ends as failed with why.
- **The roots are roots like any other.** `from` says the template, its version, and the instance a root was made with (`instanceId`: the id of the main root). Nothing reads it back: a template changed or removed changes nothing of an instance.
- **`instance/list`** answers the instances of the account, each with the doc pages made with it. Removing an instance is removing its roots.

## Actions

```text
GET  /action/list   ?limit?              { actionList, actionCount }      the latest first
GET  /action/get    ?actionId            { action }
POST /action/clear  {}                   { removedCount }

action = { actionId, kind: "fileImport" | "snapshotCreate" | "snapshotRestore" | "rootRemove"
                         | "templateFreeze" | "templateInstantiate" | "versionFreeze" | "versionPush",
           status: "queued" | "running" | "done" | "failed",
           label, param, target: { kind: "root", id, vaultId, rootKind } | { kind: "template", id },
           result, message, logList: [{ time, text }],
           actor: { userId, clientInstanceId, keyId? },      keyId: started by a program with a key
           timeCreated, timeStarted, timeEnded, durationMs }
```

As in the [code contract](../../code/doc/remote-code-contract.md#actions): a write that starts an action answers at once; an action is carried out once; its log is read while it runs; one left open longer than a worker lives is failed by the service, and its root is free again; an account keeps its latest ended actions.

## The maintenance door

A backend answers the same routes at **a second door**, for whoever runs it: a script that rewrites the items of every doc page after a format changed, a check of what is kept. Nobody is signed in there. Who may reach it is decided by the platform the backend runs on (on AWS: who may invoke its function), never by a token.

```text
a request at the maintenance door = { userId, method, path, args, timeZone? }
  -> every route above, answered as the account userId
  -> and the routes only this door has:

GET  /maintain/account/list                           { accountList: [{ userId, vaultCount, rootCount, snapshotCount }] }
POST /maintain/account/remove                         { removedRowCount }       as the account userId
GET  /maintain/root/check   ?vaultId&rootId           { check }
POST /maintain/root/repair  { vaultId, rootId }       { check, removedCount }

check = { rootId, kind, revision, fileCount, size,
          counter: { fileCount, size }, isCounterRight,     what the root says it holds
          objectCount, orphanCount, orphanSize,             bytes no file names
          missingList: [path] }                             files whose bytes are gone
```

- **The same routes, the same model**: maintenance works through what a page works through, never on what a backend stores. A run that rewrites items walks `model/item/list`, reads with `file/read`, and writes with `file/change` and the hash it read as `hashBase` ([a maintenance run](README.md#a-maintenance-run)).
- **`/maintain/*` is answered at this door only**: at the door of a page it is `-8` (`maintainDoorOnly`).
- **`maintain/account/remove`** removes everything the service holds of one account: its vaults, the default one too, with their roots, files, snapshots, templates (taken out of the catalogue), uploads and actions. It is for an account that is gone: a page removes what an account holds piece by piece, and never its default vault. An account removed this way and served again starts anew, with a new default vault.
- **`maintain/root/repair`** removes the bytes no file names (what a write that died halfway leaves) and sets the counters to what the files say. A file whose bytes are gone is told, not repaired.

## Limits

`limit` of the status, each a number; sizes in bytes. A request past one is `-10` with `data.limit` naming it. An action that finds a zip larger than a root may be ends as failed, and says so.

| limit | of |
| --- | --- |
| `vaultCountMax` | the vaults of one account |
| `docPageCountMax`, `workspaceCountMax`, `snapshotCountMax` | the doc pages, workspaces and snapshots of one vault |
| `mountCountMax` | the doc pages one workspace mounts |
| `rootFileCountMax`, `rootSizeMax` | the files of one root; their bytes together |
| `fileSizeMax` | one file |
| `fileInlineMax` | what one file says inline, in a request or an answer |
| `readInlineMax`, `readFileCountMax` | the inline bytes of one answer of `file/read`; the paths one names |
| `changeFileCountMax` | the files one change list touches |
| `uploadSizeMax` | one upload |
| `itemListCountMax` | the items one answer of `model/item/list` lists |
| `templateCountMax`, `templateVersionKeepMax` | the templates of one account; the versions one template keeps |
| `templateInstanceCountMaxDefault`, `templateInstanceCountMax` | how many instances one account holds of a template that says nothing; the most a template may say |
| `templateMemberCountMax` | the accounts and roles the audience of one template lists |
| `versionCountMax` | the versions one doc page keeps (none is removed by itself: past it, a push is refused until an old one is removed) |
| `keyCountMax` | the keys one account has at the service ([keys](../../key/doc/README.md)) |
| `actionOpenCountMax`, `actionKeepMax` | the actions open at once; the ended ones kept |
