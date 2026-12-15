<!-- The contract of the deployment service: every request a backend answers, with its shapes and codes, products (deployments placed as an application, with a role and ways in), what a target answers to a visitor, and what a builder is told. This document is the source of truth; a backend (on AWS: @aws_oa/_doc_page_deploy) is written to answer it, and the client of the portal (comp-mdx/console/DeployApi.js) to ask it. Parent document: README.md, which says what the resources are. -->

# Contract of the Deployment Service

A **deployment service** puts the other two subsystems together: it builds a workspace of the [vault service](../../vault/doc/README.md) with the code an **environment** takes from the [code service](../../code/doc/README.md), and places what was built at **targets**, where people open it ([what the resources are](README.md#the-concepts)). This document says how a page, a builder and a visitor talk to one. It names no platform.

<!--renderComp=DiagramText-->
```text
a page (the portal)                      a deployment service
  GET  {url}/status            ───────►  what it is, who may use it       no credential
  GET  {url}/overview          ───────►  everything the account holds     Authorization:
  POST {url}/build/create      ───────►  the start of an action           Bearer {token}
  POST {url}/release/create    ───────►  the start of an action
                               ◄───────  { code, message, data }
a visitor
  GET  {target url}/…          ───────►  the files of what is placed there, or the way in
a builder (the maintenance door)
  POST /maintain/build/take    ───────►  one build to make, with where its files are
```

## Requests

The rules of every service of the remote backend ([what the subsystems share](../../README.md#what-the-subsystems-share)), as the [code contract](../../code/doc/remote-code-contract.md#requests) states them: a request is `GET {url}{route}?key=value` or `POST {url}{route}` with a json mapping; every answer is one json object `{ code, message, data }`; who asks is said by `Authorization: Bearer {token}`; times are texts with their zone (`20261129_04044312+09`, the zone asked by `timeZone`); ids are made by the service.

| code | means | http | `data` |
| --- | --- | --- | --- |
| `0` | done | 200 | what the route answers |
| `-1` | the request is wrong | 400 | |
| `-2` | not now | 409 | `reason`: `busy` (`actionId`), `changed` (`revision`), `held` (what holds it), `exists`, `notBuilt`, `notPlaceable`, `notReached` (which service) |
| `-3` | no such thing, or no such route | 404 | |
| `-7` | not signed in, or a session the service does not serve | 401 | `reason` when there is one |
| `-8` | signed in, and not allowed | 403 | `reason` |
| `-10` | over a limit | 413, 429 | `limit` |

## Who is served

**The portal** is served by the rule of every service of the backend ([who is served](../../code/doc/remote-code-contract.md#who-is-served)): the access rules of the status (`access.use`: a role, with or without MFA, set by the deployment in [its shared config](../../config/doc/README.md#access)), an account that is not disabled. An account sees its own things only.

Two kinds of routes are served otherwise, and the contract says so at each:

| a route for | is served to | example |
| --- | --- | --- |
| **a visitor** (`/gate/*`) | `/gate/info`: anybody. `/gate/enter`: any account of the identity provider that is not disabled, whatever its roles, and without the MFA rule of the service. `/gate/link/enter`: anybody holding an [account link](../../account-link/doc/README.md) that is active, of an account that is not disabled | somebody opening a site that is not public |
| **what every account shares** (`/domain/*`, an address of the service itself) | an account the level `system` of the access rules serves (`access.system` of the status; `-8` `roleRequired` with `level: "system"` otherwise, or the MFA answers of that level) | attaching a domain |
| **what lets other accounts in** (a change of a [product](#products), an environment [offered](#an-environment-offered)) | the level `system` again | making a product |

## The service

```text
GET /status       { service: "react-doc-deploy", contractVersion: 1,
                    auth, limit, clientInstanceHeader,
                    access: { use, system },          who uses the portal; who changes what every
                                                      account shares (left out by a deployment: as use)
                    targetTypeList: [{ id, label, editAudienceList: [audience] }],     static-site, product
                    audienceList: [{ id, label }],    who may see a deployment: public, account, member, owner
                    portalModeList: [{ id, label }],  all, listed
                    gate: { cookiePrefix, tokenExpireSec },
                    isDomainOn }                      the backend can attach domains
GET /account      { account }
GET /overview     { account, environmentList, deploymentList, buildList, targetList, releaseList,
                    productList, domainList, endpointList, addressList,
                    actionList, actionOpenCount,
                    workOpenCount }                   builds a builder has not ended yet

account = { userId, userName, environmentCount, deploymentCount, buildCount, targetCount, productCount, size,
            isSystemServed }                  this session is served at the level system
```

`/overview` is everything of the account at once: what a console opens with, and asks again while `actionOpenCount` or `workOpenCount` is above 0. `buildList` holds the latest builds of every deployment (`buildOverviewMax` of each); `releaseList` every release that is not replaced, and the latest replaced ones.

## What the other services hold

The service reads the code service and the vault service **as the account that asks**, at the door those services have for one another ([the door between subsystems](README.md#the-door-between-subsystems)). A page asks the deployment service only.

```text
GET /source/list   { vault: { isReached, message, workspaceList: [workspace] },
                     code:  { isReached, message, libraryList: [library] } }

workspace = { vaultId, vaultName, workspaceId, name, revision, mountRevision,
              mountList: [{ alias, docPageId, docPageName, isMain }],
              template: { templateId, templateName,          the template it was made of (null: of none)
                          environmentOffered: { environmentId, name, ownerId, ownerName } | null } | null }
library   = { libraryId, name, libraryType, revision, entryCount }        exposed ones only
```

`vault` also answers `templateList: [{ templateId, name, kind, version }]`: the [templates](../../template/doc/README.md) the account holds at the vault service, which an environment of it is [offered](#an-environment-offered) to the instances of.

A service that is not reached (`isReached: false`, with why) leaves its list empty and nothing else fails: what the account has here is still shown.

## Environments

An environment is **a choice of libraries**: at most one of each library type, each at one revision.

```text
GET  /environment/list                         { environmentList }
GET  /environment/get        ?environmentId    { environment, deploymentIdList }
POST /environment/create     { name?, note? }  { environment }
POST /environment/meta/set   { environmentId, name?, note? }                    { environment }
POST /environment/library/set { environmentId, libraryList: [{ libraryId, revision? }], revisionBase? }
                                                                                { environment }
POST /environment/offer/set  { environmentId, templateList: [{ templateId }] }  { environment }
POST /environment/delete     { environmentId }                                  {}

environment = { environmentId, name, note,
                libraryList: [{ libraryType, libraryId, libraryName, revision, entryCount }],
                revision,                    raised by every change of its libraries
                offer: { templateList: [{ templateId, name, kind }] },      whose instances are built under it
                deploymentCount, timeCreated, timeUpdated }
```

- **`environment/library/set`** gives the whole choice. Each library is one the code service exposes to the account (`-3` otherwise); without a `revision` it is taken at the one it has now. Two libraries of one type are `-1`. `revisionBase`: the revision of the environment the caller changed (`-2` `changed`).
- **A library is named, not held**: `libraryName` is what it was called when chosen. An environment whose library is gone or no longer exposed is not broken by it: a [check](#the-check) and a build say so.
- **An environment with no library** is the builder's own: the main project and the packages it brings.
- **`environment/delete`** is `-2` (`held`, `deploymentIdList`) while a deployment of the account names it.

### An environment offered

An instance of a [template](../../template/doc/README.md) is a workspace of another account than the one that made the template, and that account has no library to build it with. So **the owner of a template offers one of its environments to the instances of the template**.

- **`environment/offer/set`** gives the whole list: each a template the account holds at the vault service (`-3` otherwise), named with the name it has. It asks for the level `system` of the access rules while the list is not empty (`-8` `roleRequired` with `level: "system"`): it changes what other accounts are built with.
- **An offered environment names shared libraries only**: a library the code service does not share with other accounts refuses the offer, and its choice into an offered environment (`-2` `notShared`, with `libraryIdList`).
- **A template is offered one environment.** Naming it at a second one takes it from the first.
- **The environment stays its owner's.** A deployment of another account names it and is never written into it; its libraries are read from the code service as its owner, for the account that builds, each time a check or a build is made.
- **What is taken back is said.** An offer withdrawn, an offered environment removed: a deployment under it then has no environment (`problemList`: `environmentGone`), and a build of it is the builder's own. A library no longer shared is not found (`libraryGone`), and the rest goes on.

## Deployments

A deployment is **one workspace under one environment**, with who sees it and which portals it shows.

```text
GET  /deployment/list                          { deploymentList }
GET  /deployment/get         ?deploymentId     { deployment, buildList, releaseList }
POST /deployment/create      { vaultId, workspaceId, environmentId?, name?, note? }   { deployment }
POST /deployment/meta/set    { deploymentId, name?, note? }                           { deployment }
POST /deployment/environment/set { deploymentId, environmentId | isOffered: true }    { deployment }
POST /deployment/access/set  { deploymentId, view: { audience, memberList?, roleList? } }   { deployment }
POST /deployment/version/set { deploymentId, mode: "live" | "version", versionByDocPageId? | isLatest? }
                                                                                      { deployment }
POST /deployment/portal/set  { deploymentId, portal: { mode, shownList?, defaultId?, isSwitcherOn? } }
                                                                                      { deployment }
GET  /deployment/check       ?deploymentId     { check }
POST /deployment/delete      { deploymentId }  {}

deployment = { deploymentId, name, note,
               source: { vaultId, workspaceId, workspaceName,
                         templateId?, templateName? },     the template the workspace was made of
               environmentId, environmentName,
               environmentOwner: { userId, userName } | null,     another account: an environment offered
               access: { view: { audience, memberList, roleList },
                         viewHistory: [{ audience, time, actor }],
                         edit: { audience: "none" } },
               portal: { mode: "all" | "listed", shownList: [portalId], defaultId, isSwitcherOn },
               pin: { mode: "live" | "version",          what it builds of its doc pages
                      versionByDocPageId: { docPageId: version } },
               buildLatest: buildBrief | null,        the latest build, whatever its state
               buildReady: buildBrief | null,         the latest one that was built
               placeList: [{ targetId, targetName, url, releaseId, buildId, status, time,
                             productId?, path? }],    at a product target: as which part
               productList: [{ productId, name, path }],      the products it is a part of
               timeCreated, timeUpdated }
buildBrief = { buildId, status, timeCreated, timeEnded }
```

- **`deployment/create`** names a workspace of a vault of the account (`-3` when the vault service knows none). Without an `environmentId`: a workspace made of a template is under the environment the owner of the template [offers](#an-environment-offered) to it; else it takes the first environment of the account, and makes one (`Default`, no library) when there is none. It builds nothing.
- **`deployment/environment/set`** names an environment of the account, or with `isOffered: true` the one offered to the workspace (`-3` when none is: the workspace was made of no template, or the owner of its template offers none). An environment of another account is never named by its id.
- **`source` is a name, not a hold**: the workspace may change or be removed. A deployment whose workspace is gone keeps what it built and placed, and builds no more.
- **`deployment/delete`** is `-2` (`held`) while a target shows a release of it (`targetIdList`) or a product names it as a part (`productIdList`).

### Who sees it, who edits it

Two questions, kept apart.

- **`access.view`: who sees what is placed.** `audience` is one of `audienceList`:

| audience | sees it |
| --- | --- |
| `public` | anybody with the address, without signing in |
| `account` | anybody signed in to the identity provider of the backend |
| `member` | an account signed in that is listed: its user name, its email or its user id in `memberList`, or one of its roles in `roleList` |
| `owner` | the account that holds the deployment, signed in |

  It is set at any time and holds **at every target** the deployment is placed at without a build or a release: a target answers the new way within seconds. Every change is kept (`viewHistory`, the newest last). A new deployment is `owner`.
- **`access.edit`: who changes what is shown there.** A target of the one type there is serves what was built: nobody edits at it (`edit.audience: "none"`, the one value `editAudienceList` of the type has). What a deployment shows is edited in the vault, by the account that holds the workspace, and shown by the next build.

### Which portals it shows

`portal` decides which [portals](../../../main/doc_page_impl_portal.md) of the workspace a **build** shows; it is read when a build is made, and a change shows with the next one.

- `mode: "all"`: every portal the workspace has. `mode: "listed"`: only those of `shownList` (portal ids as the page has them: `docPage:{alias}/doc`, `frontend:{objectId}/{name}`); every other portal the [check](#the-check) knows is hidden.
- `defaultId`: the portal the address opens (`""`: the documents). `isSwitcherOn`: whether the page offers its switcher of portals.
- **A hidden portal is neither listed nor opened by its address, and its code is still in what was built**: it is left out of sight, not kept secret ([how](README.md#which-portals-a-build-shows)).

### Which versions it builds

`pin` says what a build reads of the doc pages the workspace mounts ([versions](../../version/doc/README.md)):

- `mode: "live"` (what a new deployment does): what they hold now, each at its revision.
- `mode: "version"`: one [version](../../vault/doc/remote-vault-contract.md#versions) of each, named in `versionByDocPageId`. A version never changes, so a build of the same pin is the same, whatever is written in the vault since. The workspace folder itself is read as it is.

- **`deployment/version/set`** sets it: `live`; or `version` with a version of every doc page the workspace mounts (`-1` for a doc page it does not mount, or one it mounts that is not named; `-3` for a version there is not); or `version` with `isLatest: true`: each at its latest version (`-2` `noVersion`, with `docPageIdList`, while one has none). A change shows with the next build.
- **What the pin does not name stops a build**: a doc page mounted since (`versionNone`), a version removed since (`versionGone`). The deployment says its versions again.
- **The check reads a doc page as the version it names** (its model, from the zip of the version), and says of each mount its latest version and the one it holds now (`versionLast`, `versionAt`).

### The check

What the workspace needs, against what its environment provides.

```text
check = { deploymentId, isBuildable,
          source: { vaultId, workspaceId, name, revision, mountRevision,
                    mountList: [{ alias, docPageId, name, revision, state, isMain,
                                  versionLast, versionAt, versionPinned }],
                    pin },
          environment: { environmentId, name, revision,
                         ownerId,          "" : the account's own; else whose it is (an environment offered)
                         libraryList: [{ libraryType, libraryId, libraryName, revision,
                                         isFound, revisionLatest }] },
          needList: [{ kind: "package" | "type", name, byList: [alias],
                       state: "found" | "missing" | "unknown", libraryId? }],
          portalList: [{ portalId, label, kind: "doc" | "object", alias, objectId, objectName,
                         typeId, isShown, isDefault }],
          problemList: [{ kind, message, alias?, path? }] }
```

- **`needList`** is read from the [models](../../vault/doc/README.md#the-model-what-a-root-holds) of the doc pages: the packages their entries name, the types of their frontend objects. `found`: a library of the environment declares it. `missing`: the environment has a library of that type, and it does not. `unknown`: the environment has no library of that type, so the builder decides.
- **`portalList`** is the documents of every mounted doc page, and the portals the types of its frontend objects declare, as far as a library says what a type declares.
- **`isBuildable`** is false when a build would have nothing to build: the workspace is gone, it mounts no doc page, a mounted doc page is in the trash, a doc page the pin names no version of (`versionNone`) or a version gone (`versionGone`). What is missing or unknown does not stop a build: it is said.

## Builds

A build is **what one deployment was at one moment, built**: frozen, and never changed after.

```text
GET  /build/list        ?deploymentId?         { buildList }
GET  /build/get         ?buildId               { build }
POST /build/create      { deploymentId }       { build, action }      action buildSource
POST /build/cancel      { buildId }            { build }
POST /build/delete      { buildId }            {}
POST /build/url         { buildId, part? }     { url, fileName, size, expireSec }
GET  /build/file/list   ?buildId&path?         { buildId, path, itemList }

build = { buildId, deploymentId, deploymentName,
          status: "sourcing" | "queued" | "building" | "built" | "failed" | "canceled",
          statusHistory: [{ status, time, actor }],
          source: { vaultId, workspaceId, name, revision, mountRevision,
                    mountList: [{ alias, docPageId, name, revision, version, isMain }],     version 0: what it held
                    pinMode,
                    fileCount, size },
          environment: { environmentId, name, revision, ownerId,
                         libraryList: [{ libraryType, libraryId, libraryName, revision }] },
          param: { portal: { hiddenList, defaultId, isSwitcherOn } },
          builder: { name, toolchain: { name, version, commit } } | null,
          result: { fileCount, size, zipSize } | null,
          noteList: [text],                  what was not as expected, and built all the same
          message,                           why it failed
          releaseCount, timeCreated, timeEnded }
item  = { name, kind: "dir" | "file", size, fileCount? }
```

<!--renderComp=DiagramText-->
```text
POST /build/create
  sourcing ──► queued ──► building ──► built       its bundle is kept
      │           │           └──────► failed      message says why; its log is kept
      │           └──► canceled
      └──► failed            the workspace could not be read
```

- **`sourcing`** is an action of the service (`buildSource`): the workspace folder and the folder of every doc page it mounts are read from the vault, each at one revision, and kept as the **source** of the build, one zip laid out as a desk has it. The environment is resolved at the same moment. From then on the build needs neither the vault nor the code service to stay as they are.
- **`queued`**: the build waits for a [builder](#a-builder). No action is open meanwhile; `workOpenCount` of the overview counts it.
- **`building`**: a builder has it. One that does not end within `buildTimeoutSec` is failed by the service.
- **`built`**: the bundle is kept as one zip, with the list of its files.
- **`build/url`** answers where a part is downloaded from: `bundle` (the default), `source`, `log`.
- **`build/delete`** is `-2` (`held`, `targetIdList`) while a release of it is live. A build that is `queued` or `building` is canceled first.
- **A deployment keeps its latest builds** (`buildKeepMax`): an older one that is placed nowhere is dropped when a new one is made.

### A builder

A build is made **outside the service**, by a builder: a program on a machine that has what a build takes (the main project of react-doc with its dependencies). It asks for work at the [maintenance door](../../README.md#what-the-subsystems-share), so who may be a builder is the platform's to say.

```text
POST /maintain/build/take    { builder: { name, toolchain: { name, version, commit } } }
                                                 { order } | { order: null }
POST /maintain/build/upload  { buildId, takeId, part: "bundle" | "log", size }     as the account of the build
                                                 { url, method, headerMap, expireSec }
POST /maintain/build/done    { buildId, takeId, isOk, message?, noteList?,          as the account of the build
                               result?: { fileCount, size, zipSize, fileList: [{ path, size }] } }
                                                 { build }

order = { userId, buildId, takeId, timeoutSec,
          source: { url, size },                 the zip of the source
          workspaceDir, pageDirByAlias,          where the workspace and each doc page lie in it
          packageList: [{ name, commitSha, path, url }],     packages of the environment, each
                                                             the zip of its commit and its folder in it
          expect: { mainProject: { name, version, commitSha } | null } }
```

- **`take`** is asked as no account. It answers the oldest queued build of any account, now `building` and taken by this builder (`takeId`), or nothing. The two other routes are asked at the same door **as the account of the build** (`userId` of its order), as every route of an account is there.
- **A builder builds the workspace folder of the source as the main project builds one on a desk** (`react-doc build`). A package the order names that its own main project does not bring is taken from the zip of its commit.
- **What is not as the environment expects is a note, not a failure**: a main project of another version or commit than the library names, a package it brings itself at another commit.
- **`done`** with `isOk: false` fails the build with its `message`. A `takeId` that is no longer the one of the build (it was failed for taking too long, or canceled) is `-2`.

## Targets

A target is **an address that shows one build at a time**.

```text
GET  /target/list                              { targetList }
GET  /target/get        ?targetId              { target, releaseList }
POST /target/create     { targetType?, productId?, name?, note? }     { target }
POST /target/meta/set   { targetId, name?, note? }             { target }
POST /target/delete     { targetId }           { action }      action targetRemove

target = { targetId, name, note, targetType, key,
           url,                                 its generated address
           addressList: [{ addressId, host, url, status }],
           product: { productId, name } | null, a product target: the product it shows
           release: releaseBrief | null,        what it shows now
           view: { audience, role? } | null,    who sees it now: that of the deployment placed; a
                                                product target: { audience: "permission", role }
           status: "ready" | "removing", actionIdActive,
           timeCreated, timeUpdated }
releaseBrief = { releaseId, deploymentId, deploymentName, buildId, time }
```

- **`target/create`** makes a target at once, empty, with an address of its own (`url`). `targetType` is one of `targetTypeList`:

| target type | shows | who sees it | its way in |
| --- | --- | --- | --- |
| `static-site` (the default) | one build of one deployment, placed by a release | `access.view` of that deployment | the plain one: sign in |
| `product` | one [product](#products): every part of it at its path, placed together by a release | an account that holds the role of the product (`audience: "permission"`) | the ways in of the product |

- **A product target is made for one product** (`productId`, a product of the account; `-1` without one, `-3` for none such) and shows that product only. A product is placed at any number of targets (one to try, one for everybody).
- **`key`** is the word the target is known by at its address. It never changes.
- **`target/delete`** removes the target with what it shows and its addresses, by an action.

## Releases

A release is **one build placed at one target**.

```text
GET  /release/list      ?deploymentId?&targetId?   { releaseList }
POST /release/create    { deploymentId, targetId, buildId? }   { release, action }   action releasePlace
POST /release/create    { targetId }                           { release, action }   a product target
POST /release/withdraw  { targetId }                           { target, action }    action releaseRemove

release = { releaseId, targetId, targetName, deploymentId, deploymentName, buildId,
            productId?, productName?,           at a product target: the product, and its parts as
            partList?: [{ path, deploymentId, deploymentName, buildId,          they were placed
                          versionByDocPageId }],
            status: "placing" | "live" | "replaced" | "withdrawn" | "failed",
            statusHistory: [{ status, time, actor }],
            fileCount, size, message, timeCreated }
```

- **`release/create`** places a build of the deployment at the target: the latest one that was built, or the one named (`-2` `notBuilt` when there is none). The files are put beside what the target shows; once all are there the target **turns to them whole** (within seconds, never half of two builds), and what it showed before is `replaced`, then removed. A release that fails leaves the target as it was.
- **One target shows one release.** A deployment is placed at any number of targets, and a target takes the release of any deployment of the account.
- **`release/withdraw`** takes what a target shows off it: the target answers "nothing is here" within seconds, and the files are removed by an action. The build stays.
- **Placing an older build is the way back.**
- **A release at a product target places the product**: every part, each at the latest build of its deployment that was built (`-2` `notBuilt`, with `path`, when a part has none; `-2` `notPlaceable` when the product has no entry part). The files of a part lie below its path, and the target turns to all of them at once. `deploymentId` and `buildId` of such a release are those of the entry part. A deployment is never named for a product target (`-1`), and a product target takes no release of a single deployment.

## Products

A product is **deployments of one account placed as one application for other people**: who is let in is a role, and a person registers and signs in at its own ways in ([what a product is](../../product/doc/README.md)).

```text
GET  /product/list                              { productList }
GET  /product/get         ?productId            { product, targetList }
POST /product/create      { name?, says?, note? }                               { product }
POST /product/meta/set    { productId, name?, says?, note? }                    { product }
POST /product/permission/set { productId, permission: { role, app? } }         { product }
POST /product/part/set    { productId, partList: [{ path, deploymentId }] }     { product }
POST /product/entry/set   { productId, entry: { portalId } }                    { product }
POST /product/gate/set    { productId, gateList: [{ key, title?, says?, intent, policy?, isDefault? }] }
                                                                                { product }
GET  /product/check       ?productId            { check }
POST /product/delete      { productId }         {}
POST /product/upgrade     { productId }         { product }

product = { productId, name, says, note,
            permission: { role,                 the role an account holds to be let in ("": nobody but its owner)
                          app },                the app of the shared config whose pages it shows ("": none)
            partList: [{ path, deploymentId, deploymentName, isEntry,
                         buildReady: buildBrief | null,
                         pin }],                 what its deployment builds of its doc pages
            entry: { portalId },                the portal of the entry part the address opens ("": what its build opens)
            gateList: [{ key, title, says, intent: "signIn" | "signUp", policy, isDefault }],
            placeList: [{ targetId, targetName, url, releaseId, time,
                          partList: [{ path, versionByDocPageId }] }],     the versions it shows there
            upgrade: { status: "building" | "placed" | "failed", message, buildIdList, targetIdList,
                       versionByDocPageId, actor, time, timeEnded } | null,
            targetCount, timeCreated, timeUpdated }
```

- **Every route that changes a product asks for the level `system`** of the access rules (`-8` `roleRequired` with `level: "system"`): a product lets other accounts in. Reading is the account's.
- **`product/create`** makes a product at once: no part, no role, no way in. It is placed nowhere yet.
- **`permission.role`** is one role of the [auth layer](../../../main/doc_page_impl_auth.md#accounts-and-roles), by its name. The service keeps no list of who holds it: an account says its roles with its credential. A change holds at every target of the product within seconds, and turns every cookie given before it away.
- **`permission.app`** names an [app of the shared config](../../config/doc/README.md#apps) (`access.appByName`; lower case letters, digits, `. _ -`; `""` for none; left out of a request: kept as it is). The way in asks what that app asks of the session that enters, and of the session that issued a link that enters ([what a target answers](#what-a-target-answers)). A change turns every cookie given before it away, as one of the role does. An app the shared config has not asks nothing more than the role, and the check says so (`appUnknown`).
- **`partList`** is the whole list: each a deployment of the account (`-3` otherwise) at a **path** of the product's address: `""` for the entry part, else one word (`guide`: lower case letters, digits, `-`). Two parts at one path, and a path that is a way in or `__gate`, are `-1`. A part is named, and held: its deployment is not removed while the product names it. A change of the parts shows with the next release.
- **`entry.portalId`** is a [portal](../../../main/doc_page_impl_portal.md) of the entry part, as its check lists them (`docPage:{alias}/doc`: the documents of one of its doc pages; `frontend:{objectId}/{name}`: an app). It decides where the bare address of a target leads, at once and without a build.
- **`gateList`** is the whole list of the [ways in](#the-ways-in-of-a-product). A product with none has the plain one.
- **`product/delete`** is `-2` (`held`, `targetIdList`) while a target is made for it.

### The version of a product, and its upgrade

**A product is at the versions its targets show**: `placeList[].partList[].versionByDocPageId`, the versions every part was built of (0 for a doc page a part reads as it is). Its parts are deployments, so which versions they build is their [pin](#which-versions-it-builds).

- **`product/upgrade`** brings the product to the latest versions, by the level `system`: the deployment of every part that names versions is set to the latest ones (`-2` `noVersion` while a doc page has none: nothing is changed then), every part is built, and `upgrade` says how it goes (`building`). Once every build of it is built, the product is placed at every target that showed it, as one release each (`placed`); one that fails or is canceled fails the upgrade (`failed`, with why), and nothing is placed: the targets show what they showed. One upgrade at a time (`-2` `busy`).
- **What was made of a template is not upgraded.** An instance is roots of another account, which stand alone ([templates](../../template/doc/README.md)); a product shows the deployments of its owner.

### The ways in of a product

```text
gate = { key,                the word of the way in, in the address: lower case letters, digits, "-"
         title, says,        what the page says above its form ("": the name and the line of the product)
         intent,             what the form opens with: "signIn" | "signUp"
         policy,             the sign-up policy a person registers under there, by its name
                             ("": nobody registers there)
         isDefault }         where a visitor without a cookie is sent (one of them; the first when none says so)
```

- **A way in is words and a policy.** The page is the one of the backend, as for every target ([what a target answers](#what-a-target-answers)).
- **`policy`** names a [named sign-up policy](../../config/doc/README.md#named-policies) of the backend. The service does not apply it: registering is decided where accounts are made, and what the policy gives is given there. The service reads the policies only to say what there is and whether one gives the role ([the check](#the-check-of-a-product)).
- **A link of an account is another way in**, for somebody who has no account: `POST /gate/link/enter` ([what a target answers](#what-a-target-answers)). It is none of the `gateList`: the product names nothing for it, and it takes no policy.

### The check of a product

```text
check = { productId, isPlaceable,
          partList: [{ path, deploymentId, deploymentName, isFound, isEntry, buildReady: buildBrief | null }],
          portalList: [{ portalId, label, kind, alias, objectName, isEntry }],     of the entry part
          policyList: [{ name, mode, wayList, roleList, isRoleGiven }],   the named sign-up policies of the
                                                                          backend; isRoleGiven: it gives the role
          roleList: [role],                     the roles those policies give: what a permission is picked among
          problemList: [{ kind, message, path?, gateKey? }] }
```

- **`isPlaceable`** is false when a release would have nothing to open: no entry part, a part whose deployment is gone, a part with no build that was built.
- **What does not agree is said, and stops nothing**: no role (`noRole`: only the owner is let in), a way in that names a policy the backend has not (`policyUnknown`) or one that does not give the role (`policyRoleNotGiven`: a person registers there and is not let in), an entry portal the entry part does not list (`entryUnknown`), an app the shared config has not (`appUnknown`: the way in asks nothing more than the role).
- **`policyList` is empty where the backend has no shared config**; a role is then typed, and given by an account admin.

## What a target answers

A visitor asks a target at its address: its generated one (`url`), or an [address](#addresses-and-domains) given to it.

```text
GET {target url}{path}
  -> the target shows nothing                       404
  -> the audience of what it shows is public        the file at {path}; index.html for a folder
  -> else, with the cookie of the gate              the same, while the cookie holds
  -> else                                           302 {target url}__gate/?key={key}&to={path}
GET {target url}__gate/…                            the way in: a page, always answered
a product target, beside the above
GET {target url}{gate key}                          302 {target url}__gate/?key={key}&gate={gate key}
GET {target url}            with the cookie         302 {target url}?portal={entry portal}   when the
                                                    product names one and the address names nothing
```

- **The way in** is a page that signs the visitor in with the identity provider of the backend, asks `/gate/enter`, keeps what it answers as a cookie of the target, and goes back to where the visitor wanted to go.
- **A cookie holds** until it expires (`gate.tokenExpireSec`), and until who sees the target is changed (the audience of the deployment, the role of the product): a change turns every cookie given before it away.
- **The way in knows its target by its own address.** `key` is in the address the edge sends a visitor to; an address without it (a way in opened by its plain address, a person coming back from the link of an email) is the way in of the target the address lies below: the first word of its path, or its host.

```text
GET  /gate/info    ?key | ?host  &gate?     anybody
                   { key, name, audience, auth,
                     product: { name, says } | null,
                     gate: { key, title, says, intent, policy } | null,     the way in asked for, or the default
                     gateList: [{ key, title, intent }] }                   the ways in of the product
POST /gate/enter   { key, gate? }           a visitor signed in
                   { token, cookieName, maxAgeSec, audience }

  -> the visitor may not see it (the audience table above;   -8  notInAudience
     a product: it holds the role, or is its owner)               data: { audience, role?, policy? }
  -> a product that names an app: the session does not        -7  wayNotAllowed | mfaStepUpRequired |
     meet what the app asks (the shared config, apps)             mfaSignInRequired
                                                              -8  mfaSetupRequired
                                                              data: { factorList?, way, isAuthenticatorSet?,
                                                                      isAuthenticatorAtSignIn?, wayList?, app }
  -> else                                                     the token

POST /gate/link/enter   { key, token }      anybody: token is the token of an account link
                   { token, cookieName, maxAgeSec, audience }      what /gate/enter answers

  -> the link is none, revoked, past its end                  -7  linkUnknown | linkRevoked | linkExpired
  -> its account is disabled                                  -8  accountDisabled
  -> its account must use MFA, and the session that           -8  linkMfaRequired
     issued the link had not passed it
  -> key is no target that shows a product                    -3
  -> its account is not the owner of the product, nor holds   -8  notInAudience
     the role of the product now                                  data: { audience, role, policy: "" }
  -> the product names an app, and the session that issued    -8  linkMfaRequired
     the link did not meet what the app asks                      data: { app }
  -> else                                                     the token, of that account; it ends
                                                              with the link at the latest
```

`key` is the key of a target; `host` a name [given to one](#addresses-and-domains), for a way in that has no key in its address. `name` is the name of the deployment placed there, or of the product. `/gate/info` of a target that shows nothing is `-3`.

- **`policy` of a refusal** is the sign-up policy of the way in asked for, when it names one: what the page may ask the account service for, once, before it asks to enter again ([ways in](../../product/doc/README.md#ways-in)). The deployment service gives no role.
- **The page of the way in is one page for every target.** For a product it says the product and the way in asked for, and stands the sign-in form in the page, opened as the way in says.
- **What the app of a product asks is asked at its way in** ([what an app asks](../../../package/aws-utils/doc/auth-contract.md#what-an-app-asks)): the page steps up the session as the refusal says (a code of the authenticator for apps, a code sent to the address) and asks `/gate/enter` again; a session that can pass nothing now signs in again. The owner is asked it too. A link is let in where the session that issued it would have been: it keeps that session's level.
- **`/gate/link/enter` lets a visitor in as the account that issued the link**, without signing in ([account links](../../account-link/doc/README.md#the-deployment-service-a-product)): a link that is active, whatever it gives (`read` or `edit` says what the services behind the pages answer, not who sees the pages), of an account the product lets in. The roles are those the account holds now, read where accounts are kept: a link carries no token that says them. `maxAgeSec` is `gate.tokenExpireSec`, or what is left of the link when that is less; a link revoked after it was let in is refused by every service at once, and its cookie of the pages lasts until its own end. The refusal offers no sign-up policy: a link registers nobody. It is the one route a link opens here: the service has no link door.

## Addresses and domains

Every address the backend makes is a generated one. An **address** gives something a name of a **domain** instead.

```text
POST /domain/attach     { name }               { domain, action }     action domainAttach
POST /domain/detach     { domainId }           { action }             action domainDetach
POST /address/create    { host, endpoint: { kind: "target", targetId } | { kind: "system", endpointId } }
                                               { address, action? }   action addressPlace
POST /address/delete    { addressId }          { action? }            action addressRemove

domain   = { domainId, name, status: "attaching" | "ready" | "failed" | "detaching",
             statusHistory: [{ status, time, actor }], message, addressCount, timeCreated }
endpoint = { endpointId, kind: "site" | "api", label, group, url, addressList: [address] }
address  = { addressId, host, url, domainId,
             endpoint: { kind: "target" | "system", id, label },
             scope: "account" | "system",
             status: "placing" | "live" | "failed" | "removing", message, timeCreated }
```

- **A domain** is a name the people who run the backend own (`example.dev`), known to the platform it runs on. Attaching it makes every name below it usable, once. It is shared by every account: `domain/attach` and `domain/detach` ask for the level `system`.
- **An endpoint** is something of the backend itself that has a generated address: the site of a portal, the api of a service. The list is given to the service by whoever deploys it.
- **An address of a target** (`scope: "account"`) is the account's own and is made by the request itself, with no action (it answers within seconds): `host` is one name below an attached domain (`docs.example.dev`), free (`-2` `exists` otherwise).
- **An address of an endpoint** (`scope: "system"`) changes where every account finds the backend: it asks for the level `system`, and is placed by an action.
- **`isDomainOn: false`** in the status: the backend cannot attach domains (nothing lets it). Every list is then empty, the generated addresses work as ever, and the domain routes are `-2` (`reason: "domainOff"`).

## Actions

```text
GET  /action/list   ?limit?              { actionList, actionCount }
GET  /action/get    ?actionId            { action }
POST /action/clear  {}                   { removedCount }

action = { actionId, kind: "buildSource" | "releasePlace" | "releaseRemove" | "targetRemove"
                         | "domainAttach" | "domainDetach" | "addressPlace" | "addressRemove",
           status, label, param, target: { kind: "build" | "target" | "domain" | "address", id },
           result, message, logList, actor, timeCreated, timeStarted, timeEnded, durationMs }
```

As in the [code contract](../../code/doc/remote-code-contract.md#actions). **A target does one thing at a time**: while an action works on it (`actionIdActive`), a second release, a withdrawal and a removal are `-2` (`busy`).

## The maintenance door

The same routes as an account, for whoever runs the backend ([the maintenance door](../../vault/doc/README.md#the-maintenance-door)), and the routes only this door has:

```text
GET  /maintain/account/list     { accountList: [{ userId, deploymentCount, targetCount }] }
POST /maintain/build/take, /maintain/build/upload, /maintain/build/done      a builder (above)
POST /maintain/edge/sync        { entryCount }       what the targets answer, written again from
                                                     what the service knows
```

## Limits

| limit | of |
| --- | --- |
| `environmentCountMax`, `deploymentCountMax`, `targetCountMax` | the environments, deployments and targets of one account |
| `productCountMax`, `productPartCountMax`, `productGateCountMax` | the products of one account; the parts and the ways in of one product |
| `buildKeepMax`, `buildOverviewMax` | the builds one deployment keeps; how many of them the overview lists |
| `buildOpenCountMax` | the builds of one account that are not ended |
| `sourceFileCountMax`, `sourceSizeMax` | the files of one source; their bytes together |
| `bundleFileCountMax`, `bundleSizeMax` | the files of one bundle; its zip |
| `memberCountMax` | the members and roles one audience lists |
| `addressCountMax` | the addresses of one account |
| `actionOpenCountMax`, `actionKeepMax` | the actions open at once; the ended ones kept |
