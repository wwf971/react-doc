<!-- The remote backend of react-doc: what keeps a doc page's code and its documents in a cloud instead of on a desk, places what is built of them where people open it, and keeps the services a page relies on. This document is the root: its subsystems, where a contract and a backend live, the rules they share. The code subsystem: code/doc/README.md; the vault subsystem: vault/doc/README.md; the deployment subsystem: deploy/doc/README.md; the service subsystem (the backend service subsystem): service/doc/README.md. Templates (a workspace published for other accounts, kept by the three together): template/doc/README.md. Products (workspaces placed as an application for other people, with a role and ways in of their own): product/doc/README.md. Versions (a doc page frozen and numbered, pushed from a desk, named by a deployment, upgraded in a product): version/doc/README.md. Keys (what a program asks some routes of a service with, as an account): key/doc/README.md. What a deployment tells all of them alike: config/doc/README.md. The page a person comes in by: center/doc/README.md. Their designs on AWS: aws/remote-code-aws.md, aws/remote-vault-aws.md, aws/remote-deploy-aws.md, aws/remote-service-aws.md, aws/remote-config-aws.md. -->

# The Remote Backend

A doc page of react-doc lives on a desk: its documents and its code are folders, and a development server reads and writes them. The **remote backend** is what stands in the place of those folders and that server when a doc page lives in a cloud. It is made of **subsystems**, each keeping one sort of thing and answering requests about it.

<!--renderComp=DiagramText-->
```text
on a desk                              in a cloud: the remote backend
┌───────────────────────────────┐      ┌────────────────────────────────────┐
│ a checkout of react-doc and   │      │ the code service                   │
│ of the packages (folders)     │ ───► │   git repositories, commits,       │
│                               │      │   parses, libraries                │
├───────────────────────────────┤      ├────────────────────────────────────┤
│ doc page folders and          │      │ the vault service                  │
│ workspace folders, read and   │ ───► │   vaults: doc pages and workspaces │
│ written by a development      │      │   as root folders of files, with   │
│ server                        │      │   snapshots                        │
├───────────────────────────────┤      ├────────────────────────────────────┤
│ react-doc build, and a host   │      │ the deployment service             │
│ that serves what was built    │ ───► │   a workspace under an environment,│
│                               │      │   built, placed at targets, seen   │
│                               │      │   by its audience at an address    │
├───────────────────────────────┤      ├────────────────────────────────────┤
│ the service backend of a      │      │ the backend service subsystem      │
│ page: folders of templates    │ ───► │   service templates registered by  │
│ and instances, run on the     │      │   providers, the instances each    │
│ same machine                  │      │   account holds, the calls to them │
└───────────────────────────────┘      └────────────────────────────────────┘
```

## A contract here, a backend elsewhere

Every subsystem is two things, kept apart:

- **A contract**, in this folder: what a backend answers (its routes, shapes and codes) and what its resources mean. It names no platform. The page's side (a client, a portal) is written against it alone, as a react-doc package beside it.
- **A backend**, outside this repository: code that answers the contract on one platform. The design of a backend on a platform is written here, in a folder of that platform (`aws/`), because it is read together with the contract; its code and scripts live with the platform's other services (`@aws_oa`).

So react-doc knows of no platform, and a second backend (another cloud, a server of one's own, a process on a desk) is a second folder elsewhere, with the same page.

| subsystem | keeps | its contract and portal | its backend on AWS |
| --- | --- | --- | --- |
| **code** | the code a doc page is built from: git repositories, commits, what they declare, libraries | [`code/`](code/doc/README.md), the package `remote-code` | [`aws/remote-code-aws.md`](aws/remote-code-aws.md), `@aws_oa/_doc_page_code` |
| **vault** | what a development server reads and writes: doc pages and workspaces as root folders of files, under vaults, with snapshots | [`vault/`](vault/doc/README.md), the package `remote-vault` | [`aws/remote-vault-aws.md`](aws/remote-vault-aws.md), `@aws_oa/_doc_page_vault` |
| **deploy** | what puts the two together: environments (a choice of libraries), deployments (a workspace under an environment, who sees it), builds, targets, releases, addresses | [`deploy/`](deploy/doc/README.md), the package `remote-deploy` | [`aws/remote-deploy-aws.md`](aws/remote-deploy-aws.md), `@aws_oa/_doc_page_deploy` |
| **service** | the backend services a page relies on: service templates registered by providers, the instances each account holds of them, every call from a page to the service that answers it | [`service/`](service/doc/README.md), the package `remote-service` | [`aws/remote-service-aws.md`](aws/remote-service-aws.md), `@aws_oa/_doc_page_service` |

**The code service and the vault service do not know each other, nor the deployment service.** The code service keeps what a page is built from, the vault service what it shows. The deployment service stands on both: it reads them, as the account that asks, and they are told nothing. So either is used alone, and a deployment names what it takes from them without holding it ([what names what](deploy/doc/README.md#what-names-what)).

**The backend service subsystem stands beside the three, and knows none of them.** A page shows documents and data; some pages need something that runs for the person signed in (a queue, a machine started for an hour). On a desk that is an instance of the [service layer](../main/doc_page_impl_service.md), run by a backend on the same machine. In a cloud the kernel stands in its place: it runs no service itself, keeps who offers which service (a **provider**, deployed by whoever runs the backend, registers its template) and which account holds which instance, and carries every call. A doc page names the kernel once and a service by the name of its template, so nothing of a page says where a service runs ([The Backend Service Subsystem](service/doc/README.md)).

**Templates are kept by the three together.** A workspace an account publishes so that other accounts make their own of it is no subsystem of its own: the vault service keeps the template and its instances, the deployment service which environment an instance is built under, the code service which libraries that environment may name ([Templates and Instances](template/doc/README.md)).

**A product is kept where its pieces are.** Workspaces of one account placed as an application for other people, who register and sign in at its own pages and never see a console, are no subsystem either: the deployment service keeps the product (its parts, its entry, its ways in, the target type that shows it), the accounts who holds its permission (a role), and the shared config who may take that role by registering (a sign-up policy) ([Products](product/doc/README.md)).

**A version is kept where its parts are too.** A doc page frozen as a numbered version is the vault's; which version a deployment builds, the version a product shows and its upgrade are the deployment service's; the push from a desk is the command line of react-doc ([Versions](version/doc/README.md)).

**Two things stand beside the subsystems**, and belong to none of them:

| | what it is | where |
| --- | --- | --- |
| **the shared config** | what a deployment tells its services alike: who may register and what a new account is given (`signUp`: the general policy of the management center, and a named one per application), who each service serves and with which second factor (`access`). Written in one place, read by each service while it runs | [`config/`](config/doc/README.md); on AWS [`aws/remote-config-aws.md`](aws/remote-config-aws.md), `@aws_oa/_doc_page_config` |
| **the management center** | the page a person comes in by (signs in, registers) and sees what the account keeps at each service from: the landing portal of a doc page whose other portals are those of the services | [`center/`](center/doc/README.md), the package `remote-center`; on AWS the page `@aws_oa/_doc_page_center` |

**Accounts are not a subsystem of the remote backend.** Who a person is, how they sign in and register, and which roles an account holds belong to the [auth layer](../main/doc_page_impl_auth.md) of the page and to an identity provider behind it (on AWS: the kind `cognito` of the package `aws-utils`, `@aws_oa/_0_auth_cognito`). The backend asks three things of it, and nothing of how it does them: a credential that says who asks, the roles of that account, and whether its session passed a second factor. So the identity provider is replaced without a subsystem changing ([another identity provider](../main/doc_page_impl_auth.md#another-identity-provider)).

## What the subsystems share

- **One shape for every answer**: `{ code, message, data }`, as everywhere in react-doc ([one shape for every answer](../AGENTS.md#one-shape-for-every-answer)).
- **A backend is asked by the page itself**, over https, as the person signed in: a credential of the [auth layer](../main/doc_page_impl_auth.md), handed out by an auth provider of the page. So it works from a built page as from a development server.
- **Who is served is decided by the backend, at every request**, by **access rules**: a role the account holds, with or without a session that passed a second factor (MFA), per service and level ([who is served](code/doc/remote-code-contract.md#who-is-served)). The rules are the deployment's, set for all services in [its shared config](config/doc/README.md#access); a service says the ones that hold in its status, and a page only shows what the session says.
- **What an account has from its start is made by the service that keeps it**, the first time it serves the account, never by whoever made the account: the vault service makes [the default vault](vault/doc/README.md#the-default-vault). So no subsystem knows how accounts come to be.
- **Everything is kept per account**, under the user id of the backend's own user table, never under a name. What one account lets others use (a template, an environment offered to its instances, a shared library) stays a thing of that account, read where it is kept; what accounts find of it is a pointer in a place that is no account's.
- **Ids are made by the backend** (`0-9a-z`, no meaning in them); **a time is a text with its zone** (`20261129_04044312+09`).
- **A resource of one kind has a place of its own** in what a backend stores (on AWS: a prefix of a bucket per kind, below the user id).
- **Long work is an action**: a request starts it and answers at once, and the action says how it goes. No request waits for a repository to be fetched.
- **The logic of a backend knows no platform**: what answers a route is written against a table and a store of objects it is handed, so the same code runs in a function of a cloud, in a container and on a desk. The platform is at its edges only (the door a request comes through, the adapters of the table and the store, how an action is started).
- **What the subsystems do the same way is written once**, on both sides. A backend is a class below one frame (on AWS: `@aws_oa/aws_utils/remote_service_util.py`: how a request finds its route and its account, who is served, the actions), and a console is built of one kit (the package [`remote-console`](console/doc/README.md): the client of a contract, who is served, the frame of a console, its table and dialogs). A new subsystem adds its routes and its places.
- **A backend may have a second door, for maintenance**: the same routes, asked as an account by whoever runs the backend, without a person's session ([the maintenance door](vault/doc/README.md#the-maintenance-door)). Who may reach it is the platform's to say. Maintenance then works through the routes and the model of a subsystem, never on what a backend stores.
- **A backend has a third door, for the other subsystems**: the routes of an account, asked as that account by another service of the backend working for it, and none of the maintenance door ([the door between subsystems](deploy/doc/README.md#the-door-between-subsystems)). Who may reach it is the platform's to say again. So a subsystem reads another through its contract, never through what it stores, and no page carries a credential from one service to the next.
- **A backend has a fourth door, for programs**: the paths below `/k/`, asked with a **key** of an account instead of a session ([keys](key/doc/README.md)). A key is made by a person, opens a few routes for named things, and is served by the same access rules, with the roles the account holds now. Every service has the same mechanism (the frame); each says what its keys may be given.
- **A route may be for more people than the portal is.** A subsystem says so at the route: answered to anybody, or to any account signed in whatever its roles ([who is served](deploy/doc/remote-deploy-contract.md#who-is-served)). Everything else is for an account the service serves.

## Folders

```text
backend_remote/
  README.md               this document
  code/                   the code subsystem: the package remote-code
    doc/                    what it is, its contract, what a parse reads
    comp-mdx/               its console and its portal
  vault/                  the vault subsystem: the package remote-vault
    doc/                    what it is, its contract
    comp-mdx/               its console and its portal
  deploy/                 the deployment subsystem: the package remote-deploy
    doc/                    what it is, its contract
    comp-mdx/               its console, its portal, the way in of a target
  service/                the backend service subsystem: the package remote-service
    doc/                    what it is, its contract (to a page, and to a provider)
    comp-mdx/               the type of backend a doc page declares, its console and its portal
  console/                what the consoles share: the package remote-console
  center/                 the management center: the package remote-center
    doc/                    what it is, a center in a doc page
    comp-mdx/               its home (the way in, what the account keeps), as a mode and a portal
  config/                 the shared config of a backend: what its sections mean (no page side)
    doc/
  template/               templates and instances: one concept kept by the three subsystems (no
    doc/                    contract of its own: its routes are in theirs)
  version/                versions of a doc page, pins, upgrades, pushing from a desk (doc only)
    doc/
  key/                    the keys of every service: what a program asks with (doc only)
    doc/
  product/                products: one concept kept by the deployment service, the accounts and
    doc/                    the shared config (no contract of its own)
  aws/                    the design of the backends on AWS
    remote-code-aws.md
    remote-vault-aws.md
    remote-deploy-aws.md
    remote-service-aws.md
    remote-config-aws.md
```
