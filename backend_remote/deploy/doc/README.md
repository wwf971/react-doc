<!-- The deployment service of the remote backend of react-doc: what it keeps (environments, deployments, builds, targets, releases, products, addresses), how those hold together, how it stands on the code service and the vault service without either knowing it, who sees a deployment and which portals it shows, and the console and portal that manage it. Parent document: @react-doc/backend_remote/README.md. The wire contract is remote-deploy-contract.md; the design of a backend on AWS is @react-doc/backend_remote/aws/remote-deploy-aws.md. -->

# remote-deploy: the Deployment Service

The [code service](../../code/doc/README.md) keeps what a doc page is built from, the [vault service](../../vault/doc/README.md) what it shows. Neither knows the other. The **deployment service** puts them together: it takes a **workspace** of a vault and the libraries an **environment** chooses, has them **built** into a bundle of static files, and **places** the bundle at a **target**, where people open it at an address.

This package is the general side of it: the **contract** a backend answers ([remote-deploy-contract.md](remote-deploy-contract.md)) and the **portal** that works any backend answering it. A backend lives outside this repository (on AWS: `@aws_oa/_doc_page_deploy`).

<!--renderComp=DiagramText-->
```text
 the code service          the deployment service                         a visitor
┌──────────────────┐      ┌──────────────────────────────────────────┐
│ libraries        │ ◄┄┄┄ │ environment   a choice of libraries      │
└──────────────────┘ named│      ▲ named                             │
 the vault service        │ deployment    one workspace under one    │
┌──────────────────┐ named│      │        environment: who sees it,  │
│ workspace        │ ◄┄┄┄ │      │        which portals it shows     │
│  └ doc pages     │      │      ▼ built, each time anew             │
└──────────────────┘ read │ build         the workspace at one       │
        ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄► │      │        moment, frozen, then built │      ┌──────────────┐
 a builder                │      ▼ placed                            │      │ opens the    │
┌──────────────────┐ asks │ release       one build at one target    │      │ address:     │
│ has the main     │ ───► │      │                                   │      │ the files,   │
│ project: builds  │ for  │      ▼ shown                             │ ───► │ or the way   │
│ what waits       │ work │ target        an address                 │      │ in           │
└──────────────────┘      └──────────────────────────────────────────┘      └──────────────┘
```

## The concepts

- **An environment** is a choice of libraries of the code service: at most one of each type (packages, components, types, auth kinds, storage types), each at one revision. Under it a workspace has what it needs: the [check](#the-check) says whether it does. An environment with no library is the builder's own: the main project and the packages it brings. An environment may be **offered** to the instances of a template: a deployment of another account is then under it ([an environment offered](#an-environment-offered)).
- **A deployment** is one workspace of a vault under one environment. It says **who sees it** and **which portals it shows**, and it is what gets built and placed. One workspace may have several deployments (the same pages for two audiences, under two environments).
- **A build** is the workspace at one moment, frozen and then built. It keeps its **source** (the workspace folder and every doc page it mounts, as one zip) and its **bundle** (what was built, as one zip), and what its environment was. It is never changed after.
- **A target** is an address that shows one thing at a time. Its type says what: `static-site` shows one build of one deployment, a folder of static files; `product` shows a [product](#products), every part of it at its path.
- **A release** is one build placed at one target (at a product target: every part of the product, placed together). A deployment is placed at any number of targets; placing an older build is the way back.
- **A product** is deployments of the account placed as one application for other people: a role says who is let in, and it has ways in of its own, where a person registers or signs in ([Products](#products)).
- **An address** gives a target, or something of the backend itself, a name of a **domain** instead of the generated one.
- **An action** is work of the service that takes longer than a request: the source of a build read, a bundle placed, a target removed, a domain attached.

Everything is kept **per account**, but a domain and an offer: an account sees what it made, and nothing of another one but an environment offered to a workspace of it.

## What names what

<!--renderComp=DiagramText-->
```text
library ◄┄┄ environment ◄─── deployment ┄┄┄► workspace          build ◄─── release ───► target
 named         held by its     names its                         held while    one at a time
 (id, name,    deployments     workspace                         it is live
 revision)                     (id, name)
```

- **What is outside is named, never held.** A deployment names its workspace, an environment its libraries: by id, with the name each had. The vault service and the code service know nothing of deployments, so a workspace is changed or removed, and a library changed or no longer exposed, at any time. What is then missing is **said** (the check, a note of a build), and the rest goes on: a deployment whose workspace is gone keeps what it built and placed.
- **What is frozen stands alone.** A build read its workspace and resolved its environment at one moment, and remembers which revisions it took. It needs neither service afterwards, and nothing follows a link back.
- **Inside the service, what is live is held.** A build a target shows is not removed, nor its deployment; an environment a deployment names is not removed.

### An environment offered

A [template](../../template/doc/README.md) is made by one account, and its instances are workspaces of other accounts. An instance needs the code its doc pages are built from (a package, the types of its objects), and the account that holds it has no library: the code service serves whoever runs the backend. So the environment is the one thing of a deployment that may be another account's.

<!--renderComp=DiagramText-->
```text
the owner of the template               another account
  environment CV kit                      workspace My CV   says: made of the template CV
    libraries (shared, at the               │
    code service)                           ▼ deployment/create, no environment named
    offered to: template CV   ◄────────  deployment My CV
                                            environment: CV kit, of the owner
                                          check, build: the libraries read as the
                                            owner, for this account
```

- **The offer is the owner's, by template.** An environment says the templates it is offered to the instances of; the deployment service reads from the vault service that a workspace says a template, and nothing more of templates.
- **Named, never copied.** The deployment names the environment where it is kept. A copy in the other account would name libraries that account cannot read, and would go stale with every change of the owner's.
- **Three consents, each where the thing is kept**: the template is offered (vault), the environment is offered to its instances (here), each of its libraries is shared (code). Any of them taken back is said by the check, and a build goes on with what the builder has.
- **A build remembers whose environment it took** (`environment.ownerId`), and the packages it is handed are fetched as that owner, for the account of the build.

### The door between subsystems

The service reads the two others **as the account that asks** (and the libraries of an offered environment as their owner, for the account that asks), at a door each service of the remote backend has for the others ([what the subsystems share](../../README.md#what-the-subsystems-share)): the routes of an account, asked without a person's token by a service the platform lets through. It reads only: the exposed libraries of the code service, the workspaces, files and [models](../../vault/doc/README.md#the-model-what-a-root-holds) of the vault service. A page never carries a credential from one service to another, and asks the deployment service only.

## A build, in two hands

<!--renderComp=DiagramText-->
```text
POST /build/create
  the service (an action)         reads the workspace folder and the folder of every doc page it
    sourcing                      mounts, each at one revision; resolves the environment; keeps
                                  the source as one zip
  the build waits                 queued: no action is open, a builder is asked for
  a builder (outside the service) takes it at the maintenance door; reads the source; builds the
    building                      workspace folder as on a desk (react-doc build); puts the
                                  bundle; says it is done
  built | failed                  the bundle and its file list are kept; or why, with its log
```

- **The service builds nothing itself.** A build takes the main project of react-doc with its dependencies, which is more than a function of a cloud holds and nothing a service of rows and zips should own. So building is **a part of its own**, with a narrow order ([a builder](remote-deploy-contract.md#a-builder)): where the source is, which packages the environment names, where the bundle goes. Any machine that has the main project is a builder: a desk now, a container later. Until one asks, a build waits.
- **A source is a desk folder.** A vault keeps the mounts of a workspace itself, since nothing lies beside a root there. A desk names doc pages by their folders. The source of a build is laid out as a desk has it, and its workspace file is the one of the vault with its doc pages written from the mounts:

<!--renderComp=DiagramText-->
```text
the vault                               the source of a build
workspace Site                          workspace/.doc-workspace/workspace.yaml
  guide -> doc page A (the main one)      docPageList: [{ alias: guide, dir: ../../page/guide }, …]
  notes -> doc page B                     config: what the build shows (below)
                                        page/guide/…      the files of doc page A
                                        page/notes/…      the files of doc page B
```

- **Every root is read at one revision.** A root that changes while it is read is read again from its start; a source never holds a doc page half changed.
- **What the environment expects and the builder has not is a note, never a failure**: a main project at another commit than the library names, a package the builder brings itself at another commit, a package that could not be fetched. A build says what it was built with (`builder.toolchain`) and what was not as expected (`noteList`).

### The check

Before anything is built, the service says what the workspace needs against what the environment provides ([the check](remote-deploy-contract.md#the-check)): the packages the entries of its doc pages name and the types of their frontend objects, each `found`, `missing` or `unknown`; the portals a build would have; what stands in the way (a mounted doc page in the trash, no mount at all). Only the last stops a build.

### Which portals a build shows

A doc page may be many things at once: its documents, and the [portals](../../../main/doc_page_impl_portal.md) its frontend objects provide. A deployment decides which of them the built page offers (`portal`): every one, or only the ones chosen; which one the address opens; whether the page draws its switcher.

**The mechanism is the config of the built page, written when a build is made.** The source of a build is a copy, and its workspace file gets a config layer over its own: `PortalHiddenList` (every known portal that is not chosen), `PortalDefault`, `PortalSwitcherIsOn`. The page reads them as it reads any config. The workspace in the vault is not touched, and a change shows with the next build.

- **A hidden portal is neither listed nor opened by its address.** Its code is still in the bundle: every component of a page is loaded by one build, so hiding is leaving out of sight, not keeping secret. What must not be seen is kept by [who sees the deployment](#who-sees-it-who-edits-it), or left out of the workspace.
- **Leaving the code of a portal out of a bundle** (a bundle per portal, or the files of a portal not answered by a target) needs the page to load its portals apart, which it does not yet ([TODO](../../../main/doc_page_impl_TODO.md#remote-deploy-portal-split)).
- **Only known portals are hidden by a list**: the documents of each doc page, and the portals the types of its objects declare, as far as a `type` library of the environment says what a type declares. A portal an object declares itself is not known to the check.

## Who sees it, who edits it

Two questions, and a deployment answers each on its own.

| | who **sees** what is placed | who **edits** what it shows |
| --- | --- | --- |
| said by | `access.view` | `access.edit` |
| values | `public`, `account`, `member`, `owner` | `none` at a static site |
| changed | at any time; every target answers the new way within seconds, nothing is built again | not there: in the vault, by the account that holds the workspace |

- **Seeing is decided where the files are answered.** A target answers its files to anybody when its deployment is `public`. Otherwise a visitor is sent to **the way in** of the target: a page that signs the visitor in with the identity provider of the backend and asks the service whether this account is of the audience. The service answers a token of that target, which the visitor carries as a cookie; the target then answers its files while the cookie holds ([what a target answers](remote-deploy-contract.md#what-a-target-answers)).
- **A change of the audience turns every cookie given before it away.** Whoever was let in is asked again.
- **A visitor needs no role.** The portal of the service is for accounts that hold its role, with MFA. The way in is for any account of the identity provider: the audience of the deployment decides, not a role of the backend.
- **Editing is not seeing with more rights.** A static site is what was built; nobody edits there. Who edits what a deployment shows is who may change the workspace in its vault, and a change shows with the next build. A target type that serves a workspace live would give `edit` more values; the contract keeps the place for it.

## Products

A deployment placed at a target is a site: its audience is read from a list, and whoever is let in still came through a plain page that signs in. A **product** is what an operator places for people who are no accounts of the backend's consoles at all: an application with a permission of its own, pages of its own to register and sign in at, and an entry that opens once a person is in. What it is, what is whose and a walk through one are in [Products](../../product/doc/README.md); this is the part the deployment service keeps.

<!--renderComp=DiagramText-->
```text
product CV
  permission    the role product-cv                 named; held by accounts, kept by nobody here
  parts         /        deployment CV              named and held: each a deployment of the account
                /guide/  deployment Guide
  entry         the part at /, its portal Desk      where the bare address leads, once let in
  ways in       join     registers, policy cv       words of the address; the page is the backend's
                signin   signs in
        ▼ shown by
target (type product)    one release = every part, each at its latest build that was built
```

- **A product is made of what there is.** Its parts are deployments, built as deployments are; nothing of a workspace is copied, and a part is built again by building its deployment. One build serves everybody who is let in ([one build for everybody](../../product/doc/README.md#one-build-for-everybody)).
- **Who is let in is asked of the account, not of a list.** The way in asks the service whether the account signed in holds the role of the product; the service reads the roles the credential says and keeps no members. So a role is given and taken where every role is, and holds at once.
- **The service gives no role and registers nobody.** A way in names the sign-up policy a person registers under there; the policy is applied where accounts are made, and what it gives is given there. The service reads the policies of the backend only to say, in the [check of a product](remote-deploy-contract.md#the-check-of-a-product), which there are and whether the one a way in names gives the role.
- **A product target is a target.** It has a key, an address, names of a domain, releases and the way back like any target, and it is answered by the same edge. What differs is what decides: the product says who sees it and where its way in leads, in the place of the deployment.
- **What changes without a build**: the role (every cookie given before is turned away), the ways in, the entry. What changes with the next release: the parts.

## Addresses and domains

Everything the backend makes has a generated address: a target, the site of a portal, the api of a service. A **domain** the people who run the backend own gives them names.

<!--renderComp=DiagramText-->
```text
attach example.dev              once, by an action: every name below it is then usable
  docs.example.dev -> a target      no action, within seconds: the account's own
  manage.example.dev -> the site    by an action: an endpoint of the backend, shared by every
  api.example.dev -> an api         account, so it asks for the role of the system
```

- **A domain is shared, an address of a target is the account's.** Attaching and detaching a domain, and giving a name to an endpoint of the backend, change what every account finds: they ask for the level `system` of the access rules (`access.system` of the status), and the account says whether its session is served there (`isSystemServed`), so the console greys what it is not, with why.
- **A generated address never stops working.** A name is a second way to the same thing.
- **A backend that cannot attach domains says so** (`isDomainOn: false`), and everything else works as ever.

## Typical work

<!--renderComp=DiagramText-->
```text
new product                          -> made at once: then its role, its parts (deployments), its entry, its
                                        ways in; a target of the product; Place: every part, one release
new deployment: pick a workspace     -> made at once, under the first environment, seen by its owner
  Check                              -> what it needs, what its environment provides, its portals
  Build                              -> action: its source frozen; then a builder makes its bundle
  new target                         -> made at once, with an address of its own
  Place at the target                -> action: the files put there, then the target turns to them
  Who sees it: Anybody               -> within seconds: the address answers without the way in
later: change the workspace in the vault, Build, Place     -> the target shows the new build
       Place an older build                                -> the way back
       Withdraw                                            -> the target answers nothing
       give the target docs.example.dev                    -> a second address, at once
```

## The portal and the console

The **console** shows what an account holds at a deployment service and starts the work. It is one component in two places, built of the kit every console of the remote backend is built of ([remote-console](../../console/doc/README.md)):

- the **portal Deploy** of the object: the console in the whole window, the place the reader is at kept in the address;
- the mode **console** of the object: the same console as a block of a document.

A place is a path:

<!--renderComp=DiagramText-->
```text
/                        how it holds together, drawn: a lane per product, from its role and ways in
                         through its parts to where it is placed; then a lane per deployment, from its workspace
                         and environment through its latest build to where it is placed and who sees it
/deployment/{id}         one deployment: who sees it, who edits it, its portals, its check, its
                         builds, where it is placed
/build/{id}/a/b          one build: its history, its notes, the files of its bundle
/environment/{id}        one environment: a library per type, the deployments naming it
/product/{id}            one product: drawn as it holds together; its permission and its entry; its ways
                         in with the address of each at every target, its parts, its targets, its check.
                         Every change in a dialog, the choices read from the check (the roles the sign-up
                         policies give, the portals of the entry part, the policies there are)
/target/{id}             one target: its address, what it shows, its addresses, its releases
/address                 every address the backend generated, of the targets and of the backend
                         itself, with the names each was given; the domains
/action                  the actions
```

The type of the object brings a second portal, **Way in** (`gate`): the page a visitor of a target that not everybody sees is sent to. A backend builds a page of its own around it; a page that manages the service hides it (`PortalHiddenList`).

### A deployment service in a doc page

A deployment service is a **frontend object** of the type `remote-deploy.service`. The object keeps nothing of the service: its entry says where the service is reached, and with which session.

```yaml
# the entry asset of the object
name: Deploy
type: remote-deploy.service
metadata:
  remoteDeploy:
    url: https://deploy.example.com          # GET {url}/status says what it is
    authProvider: frontend:w6vm0oggqtz       # the auth provider whose session it is used with
```

### On this machine

`python3 local_serve.py --seed` in `@aws_oa/_doc_page_deploy` runs the whole remote backend in memory: the deployment service at `http://127.0.0.1:45203`, with the vault service and the code service beside it at their own addresses, a builder that builds with the checkout of this machine, and the targets answered below `http://127.0.0.1:45203/__site/`. The object of [the console on this machine](console.md) names that address.

## Files

```text
doc-package.yaml, type.yaml         the package; the type remote-deploy.service: its modes, its portals
doc/                                this document, the contract
comp-mdx/console/                   the client of the contract, the state of a console, its places,
                                    its menus and dialogs
comp-mdx/portal/                    the portal Deploy
comp-mdx/gate/                      the way in: the mode gate and the portal Way in
```

## What is left for later

In [TODO](../../../main/doc_page_impl_TODO.md#remote): what is left of [products](../../product/doc/README.md#what-is-left-for-later) (an instance per person, a way out, more than one permission), a builder that runs in the cloud, the code of a hidden portal left out of a bundle, a portal an object declares itself known to the check, an audience that edits (a target type serving a workspace live), a release placed at a path of a target, and being told of a build instead of asking.
