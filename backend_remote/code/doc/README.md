<!-- The code service of the remote backend of react-doc: what it keeps (git repositories, commits, parses, libraries), how those hold together, and the console and portal that manage them. Parent document: @react-doc/backend_remote/README.md. The wire contract is remote-code-contract.md, what a parse reads remote-code-parse.md; the design of a backend on AWS is @react-doc/backend_remote/aws/remote-code-aws.md. -->

# remote-code: the Code Service

A doc page is built from code: the main project (react-doc itself) and packages, which bring components, types and more. On a desk that code is a checkout on disk. The **code service** is where it is kept for a deployment in a cloud: it holds **git repositories**, takes **commits** out of them, **parses** a commit into the things of react-doc it declares, and gathers those into **libraries** a deployment takes its components and types from.

This package is the general side of it: the **contract** a backend answers ([remote-code-contract.md](remote-code-contract.md)) and the **portal** that works any backend answering it. A backend lives outside this repository (on AWS: `@aws_oa/_doc_page_code`).

<!--renderComp=DiagramText-->
```text
 a host of git            the code service                      a deployment
┌──────────────┐        ┌───────────────────────────────┐      ┌──────────────┐
│ repository   │ fetch  │ git repository   one zip      │      │ takes the    │
│ (by its url) │──────► │   │ a commit is taken out     │      │ entries of   │
└──────────────┘        │   ▼                           │      │ a library,   │
                        │ commit           one zip      │      │ and the      │
 the portal             │   │ a parse reads it          │      │ files of     │
┌──────────────┐        │   ▼                           │ read │ their        │
│ shows them,  │ ◄────► │ parse            its entries  │────► │ commits      │
│ starts the   │        │   │ a library imports it      │      │              │
│ actions      │        │   ▼                           │      │              │
└──────────────┘        │ library          by name      │      │              │
                        └───────────────────────────────┘      └──────────────┘
```

## The concepts

- **A git repository** is a repository of a host (GitHub), added **by its url**, and kept as **one zip of its `.git` folder**. A **fetch** gets it from its host again and puts the new zip in the place of the one before. Nothing else is kept of it.
- **A commit** is the file tree of one git commit, kept as **one zip of its files**. It is **taken out** of the zip of a repository: by a branch, a tag or a sha. It keeps what git says of it (its sha, message, author, time) and **remembers where it came from** (the repository, its url, the ref).
- **A parse** is one reading of a commit by the **parser**: the list of the things of react-doc the commit declares, its **entries**, and the manifests that could not be read. A parse is **never changed** once made. A commit parsed again (by a newer parser) has a second parse of its own.
- **An entry** is one thing a commit declares: a package (the main project among them), a doc page, a component, a type, an auth kind, a storage type, a service template ([what a parse reads](remote-code-parse.md)). It has a **name**, the **owner** declaring it, and its place in the commit.
- **A library** holds the entries of **one kind**, as a deployment takes them. It **imports parses in an order**, and an entry of a later import takes the place of one of the same name. Every change of its imports is a **revision**, kept as it was resolved. A library is **exposed** when a deployment may read it.
- **An action** is work that takes longer than a request: a repository fetched, a commit taken out, a commit parsed. A request starts it and answers at once; the action then says how far it is, and how it ended, with its log.

Everything is kept **per account**: an account sees what it added, and nothing of another one.

## What holds what

<!--renderComp=DiagramText-->
```text
git repository ┄┄┄┄► commit ◄────── parse ◄────── library
   remembered,         held by        held by
   not needed          its parses     its libraries
```

- **A commit does not need its repository.** Once taken out it stands alone. So a repository is fetched anew (its zip replaced by one holding the latest commits) or removed at any time, and no commit is asked. A commit whose repository is gone says so, and is used as before.
- **A parse holds its commit, a library its parses.** An entry names files of its commit, and a library names entries of its parses. A commit a parse reads is not removed, nor a parse a library imports: the one above goes first.

## Libraries

A library stands for one **registry of a react-doc workspace**: what a doc page of a deployment finds its things in.

| library type | the registry it stands for | its entries |
| --- | --- | --- |
| `package` | the packages of a workspace, and the main project | packages |
| `comp-mdx` | the component registry | component types |
| `type` | the type registry | types: frontend object types, kinds of data items, the others |
| `auth-kind` | the auth kinds | auth kinds |
| `asset-storage-type` | the storage types | storage types |

**Resolving by name.** The imports are read from the first to the last. An entry whose name a library holds already takes its place (the mode `name`, the one mode now). So a library is "the components of commit A, with those of the package `oa` from commit B instead": two imports, the second taking only that owner.

**Exposed, and shared.** A library is read by a deployment only once it is **exposed**. An exposed library is read by the deployments of the account that holds it; one that is **shared** too is read by deployments of other accounts: those of the instances of a [template](../../template/doc/README.md), built under an environment the owner of the template offers. Two switches of the library, both off for a new one.

**What a resolved entry says.** Its name is how a library is asked. Beside it, every entry says **which parse and which commit** it is of (`parseId`, `commitId`, `commitSha`), so what a deployment took is named exactly, whatever the names were.

## Typical work

<!--renderComp=DiagramText-->
```text
add a repository by its url        -> action: fetched, kept as a zip
  open it: its branches, tags and latest commits
  click one                        -> action: the commit taken out
    open the commit: its files, folder by folder
    Parse                          -> action: its entries read
      open the parse: its packages, components, types ...
new library (components)           -> made at once, empty
  import a parse, then another     -> revision 1, 2: resolved by name
  Expose                           -> a deployment may read it
later: Fetch again                 -> a new zip, the commits stay
```

## The portal and the console

The **console** shows what an account holds at a code service and starts the actions. It is one component in two places:

- the **portal Code** of the object ([portals](../../../main/doc_page_impl_portal.md)): the console in the whole window, the place the reader is at kept in the address;
- the mode **console** of the object: the same console as a block of a document, a box of one height.

<!--renderComp=DiagramText-->
```text
┌ [▣ Code] ← → ↑  ⌂ › Commits › f0ac1f5653 › package    [1 action] ⟳ [who] ┐
├ what the last write was told                                             ┤
│ the place: what it is, its facts, a table of what lies there             │
└──────────────────────────────────────────────────────────────────────────┘
```

- **The top place shows how the resources hold together**: the four kinds as a chain, each with how many the account holds, before any list is read.
- **A place is a path**, walked by the path bar ([a path-based view](../../../package/cloud-dev-vis/doc/card-diagram-flexible-switch.md#a-path-based-view-anywhere)): `/repo/{id}`, `/commit/{id}/package/oa` (a folder of a commit), `/parse/{id}/comp-mdx` (the components of a parse), `/library/{id}`.
- **A click on a row does the main thing of the row**: enters a repository, takes a commit out (or opens it, when the account holds it), enters a folder, opens the log of an action. The rest is in the menu of the row (its ⋯, and a right click).
- **Forms open from the thing they are about**, as dialogs: the url of a repository to add, a name. A new library is made at once, with the next free name, and opened.
- **While an action is open the console asks the service again by itself**, so a row shows its work running and ending.

### Who is served

Before anything of an account is shown, the console says whether the session is served, and why not: nobody signed in, the role missing, no authenticator app, a session older than the app. Each has the one thing to do about it (sign in, read again, sign in again). The service decides at every request ([the access rule](remote-code-contract.md#who-is-served)); what the page knows of the session is only for what it shows.

### A code service in a doc page

A code service is a **frontend object** of the type `remote-code.service`. The object keeps nothing of the service: its entry says where the service is reached, and with which session.

```yaml
# the entry asset of the object
name: Code
type: remote-code.service
metadata:
  remoteCode:
    url: https://code.example.com            # GET {url}/status says what it is
    authProvider: frontend:w6vm0oggqtz       # the auth provider whose session it is used with
```

`authProvider` names an [auth provider](../../../main/doc_page_impl_auth.md) of the page. It is left out for a service that asks for no account (one run on a person's own machine, whose status says `auth.kind: "none"`).

### On this machine

A backend can run on a desk without any cloud: `python3 local_serve.py --seed` in `@aws_oa/_doc_page_code` serves the same service in memory at `http://127.0.0.1:45199`, with a sample repository in it. The object of [the console on this machine](console.md) names that address, so this package served alone (`react-doc dev {this folder}`) shows a working console.

## Files

```text
doc-package.yaml, type.yaml         the package; the type remote-code.service: its mode, its portal
doc/                                this document, the contract, what a parse reads
comp-mdx/console/
  CodeApi.js                        the client of the contract: its routes as calls
  CodeStore.js                      the state of a console: what a code service holds, what was
                                    read of a place, the writes
  CodeNav.js                        the places as a tree of paths (for the path bar)
  CodeConsole.jsx                   what a code console is: its places, its menus and dialogs
  CodePlaceSource.jsx               the top, repositories, commits
  CodePlaceLibrary.jsx              parses, libraries
  CodeDialog.jsx                    the menus and the dialogs
  code-format.js                    shas, the words of the kinds
  RemoteCodeConsole.jsx             the mode console (a block of a document)
comp-mdx/portal/CodePortal.jsx      the portal Code
```

What every console of the remote backend has (how a request is sent, who is served, the frame with its path bar, the table of a place, the dialogs, the place of the actions) is not in this package: it is the package [`remote-console`](../../console/doc/README.md), beside this one.

## What is left for later

In [TODO](../../../main/doc_page_impl_TODO.md#remote): repositories that need a credential, a repository given as a zip, and the serving side (what a deployed page asks the code service for while it runs).
