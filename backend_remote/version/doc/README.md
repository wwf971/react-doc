<!-- Versions in the remote backend of react-doc: a doc page frozen as a numbered version, pushed from a desk with the command line, named by a deployment, shown by a product and upgraded; what a template and its instances do with them. One concept kept by the subsystems that own its parts (the vault service the versions, the deployment service what is built of them), plus the command line of react-doc and the keys it pushes with. It answers no contract of its own: the routes are in the contracts it names. Parent document: @react-doc/backend_remote/README.md. -->

# Versions

A doc page in a vault is a folder that changes: a person edits it in the console, a desk pushes it, a maintenance run rewrites its items. Everything that is built of it before versions existed read it **as it is now**. That is right for a draft, and wrong for something other people use: a product should show what its owner released, and change when its owner says, not when someone saves a file.

A **version** is a doc page frozen: its files at one moment, numbered, never changed again.

<!--renderComp=DiagramText-->
```text
 a desk (git repo)                the vault service              the deployment service
┌────────────────────┐  push   ┌───────────────────────┐ named ┌─────────────────────────┐
│ zene/doc-page      │ ──────► │ doc page Zene         │ ◄──── │ deployment Zene         │
│ react-doc remote   │  a key  │   v1  v2  v3 (latest) │       │   pin: Zene v2          │
│ push               │         │   what it holds now   │       │   built of v2           │
└────────────────────┘         └───────────────────────┘       │ product Zene  at v2     │
                                     │ frozen of                │   Upgrade -> v3, built, │
                                     ▼                          │   placed                │
                               template "Zene community"        └─────────────────────────┘
                                 version 4: Zene at v3
                                     │ instantiated: a copy, which stays as it was made
```

## The concepts

- **A version** of a doc page is its files at one moment, as one zip, numbered by the doc page: 1, 2, 3. It says where it came from (pushed from a desk, with the commit; frozen in the console) and has a note. It is never rewritten; an old one may be removed, the latest may not.
- **What a doc page holds now** is still what is edited. A doc page says its latest version, and whether it holds exactly that (`version.at`) or more (`version.isChanged`: changed in the vault since).
- **A push** is a desk sending a folder as the next version: the doc page then holds what was sent, and that is frozen. It is made by [the command line](../../../main/doc_page_impl_cli.md#pushing-a-version) with a [key](../../key/doc/README.md), so a job of a ci pushes as well as a person.
- **A pin** is what a deployment builds of its doc pages: what they hold now (`live`, a draft, a preview), or one version of each (`version`). A build of a pin of versions is the same build whatever is written in the vault later.
- **The version of a product** is the versions its targets show: what each part was built of. **An upgrade** brings it to the latest versions: the parts are pinned anew, built, and placed once all are built.

## One concept, kept where its parts are

| who | what of versions it keeps | where it is said |
| --- | --- | --- |
| **the vault service** | the versions of each doc page (rows and zips, below the doc page), the push, which version a template was frozen at, the model of a version | [its contract](../../vault/doc/remote-vault-contract.md#versions) |
| **the deployment service** | the pin of a deployment, builds read from versions, the version a release shows, the upgrade of a product | [its contract](../../deploy/doc/remote-deploy-contract.md#which-versions-it-builds) |
| **the command line of react-doc** | the push from a desk: which files go, the zip, the commit it came from | [`react-doc remote`](../../../main/doc_page_impl_cli.md#pushing-a-version) |
| **every service (the frame)** | the keys a program asks with | [keys](../../key/doc/README.md) |

- **The deployment service reads versions as it reads everything of the vault**: through the vault's routes, at the door between subsystems, as the account. It names a version by number, never holds it: a version removed is said at the next check (`versionGone`), and stops a build.
- **The vault knows nothing of who names its versions.** So it does not refuse to remove one a deployment names. It refuses to remove the latest, which is what the doc page is at.

## Pushing from a desk

<!--renderComp=DiagramText-->
```text
the console of the vault service        a doc page, Keys, New key   -> a token, shown once
the desk                                react-doc remote set <dir> --url … --vault … --doc-page …
                                        react-doc remote key <dir>      (the token, on stdin)
                                        react-doc remote push <dir> --note "…"
  -> the files git tracks (or would), zipped; node_modules never
  -> POST /k/upload/begin, PUT the zip
  -> POST /k/version/push { versionBase: the latest it saw }      an action of the vault:
       the doc page holds the zip; frozen as the next version      v3
  -> the same files again: no version ("nothing changed: at version 3")
```

- **A push does not overwrite what no version holds.** A doc page changed in the vault since its latest version refuses a push unless it is forced: whoever edited it there would lose that edit silently otherwise. Freezing a version of it first keeps it.
- **A push that crossed another one is refused**: the pusher says which version it took for the latest (`versionBase`).
- **Where a folder is pushed, and its key, are kept on the desk, never in the folder.** A doc page is often a public repository; an address of a backend and a key are not for it. A ci names them in its environment.
- **A doc page that is a package** (one with `doc-package.yaml`, served as a doc page: [a package as a doc page](../../../main/doc_page_impl_package.md#a-package-as-a-doc-page)) brings its code with it: pushing it is pushing the package. Its npm packages are not pushed; a builder installs them from its lockfile, running no script of theirs.

## Products at a version, and upgrades

<!--renderComp=DiagramText-->
```text
product Zene                    part /  deployment Zene  pin: Zene v2
  placed at target zene         shows   Zene v2
push v3 from the desk           the doc page is at v3; the product still shows v2
Upgrade (console)               pin: Zene v3 -> a build of every part -> built -> placed
                                the target shows Zene v3, at once for everybody
```

- **A product changes when its owner says.** A push, a freeze, an edit in the vault change nothing a person of the product sees until an upgrade (or a build and a release by hand).
- **An upgrade is all or nothing.** Every part is built; the product is placed only when every build is built. One that fails leaves every target as it was, and says why.
- **The way back is a pin and a release**: name an older version, build, place.

## Templates and their instances

- **A template version says the version of each doc page** it was frozen of (0 for a doc page that held more than its latest version).
- **An instance is not upgraded.** It is roots of another account, made of a template version and tied to it by nothing ([templates](../../template/doc/README.md)). A newer version of the template, or of the doc page it was frozen of, changes nothing of it. Bringing an instance up to a newer version is a merge of two folders, which is [left for later](../../template/doc/README.md#what-is-left-for-later).

## A walk through: zene

The package `zene` (`@zene-incubator/doc-page/doc/README.md`) is a music community: its documents, its data, its app on a phone and its web portal. Its folder is a doc page.

1. **The operator** makes a doc page Zene in the default vault, a key that pushes it, and pushes the folder from the repository: version 1.
2. A workspace mounts it; **a template** "Zene community" is frozen of it, offered to every account: an account makes its own community of it, with the example data copied.
3. **A deployment** of the workspace names version 1, shows the web portal only; **a product** Zene places it, with its ways in (`join`, `signin`) and its role.
4. The operator changes the docs and **pushes again**: version 2. The product still shows version 1.
5. **Upgrade**: the deployment names version 2, is built and placed. The product shows version 2; the communities made of the template are as they were made.

## What is left for later

- **A version per workspace**: the workspace folder itself is read as it is by every build. A pin names versions of the doc pages only.
- **Interactive sign-in for the command line** (a person signing in in the terminal, or through the browser) beside keys.
- **Upgrading an instance** of a template to a newer version of it.
- **A ci that pushes by its own identity** (a trust between a repository and the backend, without a key stored).
- **A version said inside the page** (the build telling the page which version it shows).
