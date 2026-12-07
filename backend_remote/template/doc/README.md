<!-- Templates of the remote backend of react-doc: a workspace (or a doc page) an account publishes so that other accounts make their own instance of it. One concept kept by the three subsystems, each for the thing it keeps: the vault service the template and its instances, the deployment service the environment an instance is built under, the code service the libraries that environment may name. This document says what a template is, where the data items of an instance are kept (the rules about remote asset storage), who may make an instance and how many, and walks through one template (a CV workspace). It answers no contract of its own: the routes are in the contracts of the three services. Parent document: @react-doc/backend_remote/README.md. -->

# Templates and Instances

A person who has just made an account holds a vault and nothing in it. Making a doc page from nothing gives an entry and a home document: enough to write, and far from a working thing such as a workspace for one's CVs, with its components, its data layout and its examples. A **template** is how a working thing is handed over: one account makes a workspace, publishes it as a template, and other accounts make **instances** of it, each a workspace of their own.

<!--renderComp=DiagramText-->
```text
 the owner of a template                      another account
┌──────────────────────────────┐             ┌──────────────────────────────┐
│ workspace CV                 │             │ workspace My CV    (instance)│
│  └ doc page cv               │   frozen    │  └ doc page cv               │
│     documents                │ ──────────► │     documents       copied   │
│     data: partition example  │  template   │     partition example copied │
│     data: partition real     │  CV, v2     │     partition real   EMPTY,  │
│       at a storage point     │             │       at a space of its own  │
│       (its owner's data:     │             │                              │
│        not in the template)  │             │ says: made of CV, version 2  │
└──────────────────────────────┘             └──────────────────────────────┘
```

## The concepts

- **A template** is a root of a vault, frozen so that accounts make their own of it: a **workspace** with every doc page it mounts, or one **doc page**. It has a name and a line that says what it is for.
- **A version** of a template is what its source held at one moment: every root as one zip of its files. A template is frozen again whenever its owner wants, and keeps its latest versions; its **head** is the latest.
- **The owner** of a template is the account that made it. The template is a row and some zips of that account, like everything a vault service keeps.
- **The audience** of a template says who may make an instance of it: only its owner, every account, or the accounts and roles it lists. A template offered to others is found by them in **the catalogue**.
- **An instance** is what an account made of a template: a workspace and its doc pages (or one doc page), in a vault of that account. **An instance is nothing but roots.** Each says where it came from (the template, the version, when), and nothing ties it to the template after: it is read, written, deployed and removed like any workspace, and it stays whatever becomes of the template.
- **A space of its own** is what an instance gets wherever the template kept data at a remote storage point ([below](#where-the-items-of-an-instance-are-kept)).
- **An allowance** is what an account admin gave one account beside what a template offers everybody: a template it may use although it is not listed, or another number of instances ([below](#who-may-and-how-many)).

## One concept, three subsystems

A template is no subsystem of its own. Each of the three subsystems that keep code, files and deployments keeps the part that is about the thing it keeps, and none learns of the others (the [backend service subsystem](../../service/doc/README.md) keeps no part of it: what a workspace relies on there is written in its files, and copied with them):

| subsystem | what of a template it keeps | why there |
| --- | --- | --- |
| **vault** | the template itself (its versions, its audience), and the instances made of it | a template is files of roots, and an instance is roots: both are what a vault keeps ([contract](../../vault/doc/remote-vault-contract.md#templates)) |
| **deploy** | which **environment** the instances of a template are built under: the owner of a template **offers** one of its environments to them | an instance is in an account that has no library to build it with; the environment is what says the libraries ([contract](../../deploy/doc/remote-deploy-contract.md#an-environment-offered)) |
| **code** | which libraries are **shared**: built with by deployments of other accounts | whose code another account is built with is the library's to say ([contract](../../code/doc/remote-code-contract.md#exposed-for-deployment)) |

<!--renderComp=DiagramText-->
```text
the owner                                         another account
  code     library Packages   exposed, shared
              ▲ named
  deploy   environment CV kit  offered to the     deployment of My CV
              ▲                instances of ────►   under CV kit (the owner's),
              │ named          the template CV      its libraries read as the
  vault    template CV  ◄──────────────────────     owner, for this account
              │ frozen of                          workspace My CV, made of
           workspace CV                             the template CV
```

- **The direction of knowing is the one there was.** The deployment service already stands on the other two and reads them; now it also reads that a workspace says a template, and whose that template is. The vault service knows no deployment and no environment; the code service knows neither.
- **Nothing is copied across accounts but the instance.** The environment and its libraries stay their owner's: a deployment of an instance names the environment, and its libraries are read where they are kept, each time a build is made. So the owner of a template keeps its instances buildable by keeping one environment, and takes that away by withdrawing the offer.
- **What is taken back is said, never a failure.** An offer withdrawn, a library no longer shared: the check of a deployment and the notes of a build say so, and the build goes on with what the builder has, as for any environment that lacks something.

## From a workspace to an instance

<!--renderComp=DiagramText-->
```text
the owner
  a workspace that works (deployed, tried)
  Vault:  Make a template of it      -> its check: what would be copied, what gets
                                        a space; then version 1 frozen (an action)
          Who may use it: Everybody  -> in the catalogue; asks the level system
  Code:   Share the libraries        -> its package library, its type library
  Deploy: Offer the environment      -> to the instances of the template

another account
  Vault:  Templates > CV > Make my own   -> an action: a workspace and its doc pages
                                            in its default vault, filled, mounted
  Deploy: New deployment > My CV         -> under the offered environment, unasked
          Build, new target, Place       -> the address of its own CV workspace
  the page: signs in, writes             -> its data at its own space
```

**A version of a template says the version of each doc page it was frozen of** ([versions](../../version/doc/README.md)): the doc page that held its latest version as it is says that number, one changed since says 0. An instance is never brought to a newer version of the template or of its doc pages.

**Freezing reads every root at one revision.** A root that changes while it is read is read again; one that keeps changing is said, and nothing is kept. A version is what all its roots held, each at one moment.

**Making an instance leaves nothing half made.** The main root is made at once and held by the action that fills it, so nothing writes it meanwhile. When a zip cannot be read or a limit is passed, what the action had made is removed, and the account holds one instance fewer than it would have.

## Where the items of an instance are kept

A doc page keeps its data as [asset items](../../../main/doc_page_impl_asset.md), most of them in the partitions of its [frontend objects](../../../main/doc_page_impl_obj_frontend.md#partitions), and each partition is bound to a [storage point](../../../main/doc_page_impl_asset_storage.md). For a template, a partition is one of two things:

| the partition is held by | in the files of the root | in a version of the template | in an instance |
| --- | --- | --- | --- |
| a local type (`file-tree`, `file-pack`) | its items | **copied**: the items as they were frozen | the same items, files of the instance |
| a point of a remote type (one a package brings: `aws-utils.remote`) | nothing but its bind (`partition.yaml`) | the bind only: **no item** | **its own space**: bound as before, to the same point, which is given a space of this instance; it starts empty |

<!--renderComp=DiagramText-->
```text
the template (its files)                     an instance (its files)
.doc-page/asset-storage.yaml                 .doc-page/asset-storage.yaml
  - id: cloud                                  - id: cloud
    type: aws-utils.remote                       type: aws-utils.remote
    config: { url: https://st… }                 config:
    auth: { provider: frontend:w6… }               url: https://st…       as said
                                                   space: cloud-w7k2…     its own
…/item/real/partition.yaml                       auth: { provider: frontend:w6… }
  storagePoint: cloud                        …/item/real/partition.yaml
  storageType: aws-utils.remote                storagePoint: cloud        as it was
```

The rules, and why each:

1. **A template holds no data of a remote partition.** What a partition keeps at a remote point lies at the backend of that point, in a space of the account that wrote it. The vault service reads files and talks to no storage service, so freezing takes none of it. This is also what keeps the owner's own data out of a template: a person works in the workspace they later publish, and what they wrote into its remote partitions stays theirs.
2. **A remote storage point of an instance is given a space of its own.** A [space](../../../package/aws-utils/doc/storage-contract.md#the-concepts) is the area of one point at its backend, per account and key, and a partition is known there by its object and its name. The frontend objects of two instances are the same objects, with the same ids. Left alone, two instances of one account would read and write one partition. So when an instance is made, the file that declares its storage points is written with `config.space` of every remote point set to the space the template said, and the id of the instance: `cloud` becomes `cloud-{instanceId}`. Nothing else of the file changes.
3. **Where a point is reached and who signs in are the template's.** `config.url` and `auth.provider` are copied as they are: a template is made on the backend its instances are made on, of a workspace that worked there. A point that does not say where it is reached is a problem of the check.
4. **The space is the workspace's, not a deployment's.** It is written into the files of the instance, so every deployment of that workspace, and the same folder opened on a desk, reach the same data.
5. **No space is made when an instance is made.** A space and a partition are made by their first write, by the page, as the person signed in ([the storage contract](../../../package/aws-utils/doc/storage-contract.md#partitions)). The vault service knows no storage service; the instance only says which space each of its points was given (`from.storageList`), so a person finds it at the storage service when the instance is removed.
6. **A partition of files is copied whole, whatever it holds.** The check of a template lists every partition with how many items would be copied, before anything is frozen: what is not meant for others is taken out of the source first, or kept in a remote partition from the start.

**What a built page needs for a remote partition is in the template already**: the bind of the partition (a built page reads and writes a remote partition, and binds none), the storage point, and the auth provider object the point names. The instance changes one value of them.

So a template is designed with two kinds of partitions, on purpose:

<!--renderComp=DiagramText-->
```text
what every instance should have alike    a partition of files      examples, forms,
                                                                    ready-made parts
what each account fills by itself        a remote partition,       its own documents,
                                         bound in the template,    its own profile
                                         empty in every instance
```

## Who may, and how many

**Who may make an instance** is the audience of the template, set by its owner:

| audience | may make an instance |
| --- | --- |
| `owner` | the account that holds the template. What a new template is |
| `account` | every account the vault service serves |
| `member` | an account that is listed (its user name, its email or its user id) or holds a listed role |

**How many** is `instanceCountMax` of the template: the instances of it one account may hold at a time.

**An allowance of the account comes over both.** An account admin may give one account something of its own, kept with the account where every service reads who the account is ([accounts](../../../main/doc_page_impl_auth.md#accounts-and-roles); on AWS the user table, `@aws_oa/_0_auth_cognito/auth_cognito_impl.md#allowances`):

```yaml
# the allowances of one account
template/w7k2m4q1x8:  { isAllowed: true, instanceCountMax: 3 }   # this template
template/*:           { instanceCountMax: 2 }                    # every template
```

<!--renderComp=DiagramText-->
```text
may this account make an instance of this template?
  its owner                                        yes
  an allowance of the account says isAllowed false no   (the template is not shown)
  the audience holds the account                   yes
  the template is offered to others, and an
  allowance of the account says isAllowed true     yes
  else                                             no   (the template is not shown)
how many may it hold?
  instanceCountMax of an allowance of the account, else of the template
```

- **What an account may is kept with the account; what it holds is counted where it is held.** The allowance is the one thing written about a template into the record of an account. How many instances an account holds now is not written anywhere: the vault service counts the roots of the account that say the template. An instance removed counts no more at once, and nothing drifts.
- **An account says its usage where it says the rest**: `GET /account` of the vault service (`templateCount`, `instanceCount`), and every template answered to an account says `usage: { isAllowed, instanceCount, instanceCountMax }`.
- **Offering to others is a matter of the backend.** Setting an audience beyond `owner`, and offering an environment to the instances of a template, change what other accounts find and are built with: they ask for the level `system` of the [access rules](../../config/doc/README.md#access) of the service, which the deployment sets. Making a template of one's own workspace, for oneself, is open to every account.
- **This model is a first one.** It answers who and how many. Plans, prices, an allowance given when an account registers and a console for allowances are [left for later](#what-is-left-for-later).

## A walk through: a CV workspace

The package `cv` (`@cv-dev/cv/doc/README.md`) keeps a person's profile and their application documents as two frontend objects, and draws them. A workspace made for it holds one doc page:

<!--renderComp=DiagramText-->
```text
doc page cv                                   kept as
  entry: packages cv, aws-utils               files
  documents: Start, the guide of the package  files
  auth provider (the user pool)               a frontend object, its entry a file
  storage point cloud (the storage service)   .doc-page/asset-storage.yaml
  object Profile
    partition example   the made-up person    files          copied
    partition real      "My data"             bound to cloud own space
  object Documents
    partition example   forms and examples    files          copied
    partition real      "My data"             bound to cloud own space
```

1. **The owner** makes the workspace, places it at a target and tries it. Then: a template of it, offered to every account; the package library that holds `cv` shared; the environment offered to the instances.
2. **A person who registered** opens Templates, picks it and gets a workspace of their own, with the example person and the standard forms in it.
3. **They deploy it**: a deployment of that workspace is under the offered environment without a question, a build is made, and it is placed at a target that only they see.
4. **They open the address** and sign in. The partition `real` of both objects is theirs, at the space the instance was given. A new document is made there, from a form of the example partition, and reads the profile they fill in beside it.

What is whose, at the end:

| | kept by | whose |
| --- | --- | --- |
| the forms, the example person | the vault: files of the instance | the person's copy |
| the profile and the documents they wrote | the storage service: a space of the instance | the person's alone |
| the components that draw them | the code service: a shared library | the owner's, read for each build |
| the page at the address | the deployment service: a release of their deployment | the person's |

## What is left for later

- **An instance brought up to a newer version** of its template. An instance stands alone on purpose; taking what a newer version changed is a merge of two folders, which nothing does yet.
- **A deployment made with the instance.** Making an instance ends in a vault; the deployment, the build and the target are three more steps a person takes. A template that says how its instances are placed would make them one.
- **Allowances given by a policy**: what an account that registers is given (beside its roles), per role, as a section of the [shared config](../../config/doc/README.md#a-section-to-come).
- **A console for allowances** in the account console. They are written through a route of the account admin and by a script of the backend.
- **A space removed with its instance.** The instance says which spaces it was given; removing them is a request to the storage service, which the vault service does not make.
