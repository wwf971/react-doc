<!-- The backend service subsystem of the remote backend of react-doc: what keeps the backend services a doc page relies on when the page lives in a cloud. Service templates registered by providers, the instances accounts hold of them, the calls to them. This document says what the concepts are, how they stand to the service layer of a desk (main/doc_page_impl_service.md), who may use a service, how a doc page relies on one, and walks through one service (a livestream). The routes: remote-service-contract.md. Parent document: @react-doc/backend_remote/README.md. Its design on AWS: ../../aws/remote-service-aws.md; the backend: @aws_oa/_doc_page_service. -->

# The Backend Service Subsystem

A doc page shows documents and data. Some pages need more: something that **runs** for the person signed in and keeps state only it can change: a queue of jobs, a connection to an outside system, a machine started for an hour. On a desk that is a **service instance** of the [service layer](../../../main/doc_page_impl_service.md): a folder with a script, run by a backend on the same machine. A page placed in a cloud has no such backend.

The **backend service subsystem** of the [remote backend](../../README.md) stands in its place. It runs no service itself. It keeps **who offers which service**, **which account holds which instance**, and it **carries every call** from a page to the service that answers it.

<!--renderComp=DiagramText-->
```text
a page (a person signed in)         the backend service subsystem    a provider
┌──────────────────────────┐        ┌───────────────────────────┐    ┌──────────────────────┐
│ a portal, a component    │        │ templates                 │    │ a service, deployed  │
│                          │  call  │   livestream  (registered)│    │ by whoever runs the  │
│ "the instance Channel 1, │ ─────► │ instances, per account    │ ─► │ backend: its script, │
│  api sessionStart"       │        │   Channel 1 of ada        │    │ its own resources    │
│                          │ ◄───── │   Channel 2 of ada        │ ◄─ │ (tables, machines)   │
│ never knows where the    │ answer │ who may: audience,        │    │                      │
│ service runs             │        │   allowance, how many     │    │ answers as the       │
└──────────────────────────┘        └───────────────────────────┘    │ instance it is told  │
        one address: the subsystem    knows every service by its     └──────────────────────┘
                                      declaration, runs none
```

## The concepts

The concepts are those of the service layer of a desk, and mean the same:

- **A service template** is what instances are made of: a name, a kind (`app` or `infra`), versions, an initial config, and what its script declares (`expose`: its apis with their parameters, the keys of its config, what it depends on, whether an account may hold several instances).
- **A service instance** is one account's own service, made of a template: a name, a config, and whatever the service keeps for it. **An instance is always made of a template and records which one.** Everything an instance holds is held for one account; two accounts never see each other's.
- **An app service** serves pages. **An infra service** serves other services, and is reached by its **infra name**; the subsystem routes the name to an instance of the calling account.
- **The registry** is everything the subsystem knows: the templates, and for each account its instances and its routes.

What differs from a desk is where the code is:

| | on a desk | at the backend service subsystem |
| --- | --- | --- |
| a template is | a folder with a script | **registered by a provider**: its declaration, and where the provider is asked |
| an instance is | a folder: a copy of the script, its config, its data | a row of the account: its config, and what the provider keeps for it |
| the script runs | in the backend, one thread per instance | at the provider, once per call, as the instance the subsystem names |
| two instances share code | never (each has its copy) | always: one provider serves every instance of its template |
| an instance is isolated by | its folder | its account and its id: a provider keeps everything per `(account, instance)` |
| who calls | the page (nobody signs in) | an account, with its roles; or nobody (an api that says it is answered to anybody) |

- **A provider** is a service as it is deployed: code that answers [the provider contract](remote-service-contract.md#the-provider-contract) (its declaration, the hooks of an instance, an api call). Whoever runs the backend deploys it, as something of its own with its own resources, and **registers** its template at the subsystem. The subsystem is told where to ask it; no page is.
- **The script of a provider is a script of the service layer**: the same class with `expose` and methods marked `@api` that a desk loads from a folder ([what a service script exposes](../../../main/doc_page_impl_service_backend.md#what-a-service-script-exposes)). What an instance is handed on a cloud is one thing more: **the account behind the call**.
- **An instance does not copy its template here**, and that is on purpose stated, not hidden: a provider that changes what an api means registers a new version, and serves the instances made before. The version an instance records says what it was made at.

## What is registered

A provider registers one template. What the subsystem keeps of it:

<!--renderComp=DiagramText-->
```text
template livestream
  name, kind                livestream, app          the name is how a page and a doc page say it
  versions                  the id of each state of its declaration
  expose                    read from the provider itself, never typed twice:
    meta                      label, description, version, author
    apiList                   every api: kind (query | command), execution (sync | async),
                              who may call (page | service | kernel | public), parameters, result
    configDefineList          the keys of an instance's config, with types and defaults
    dependencyList            the infra names it uses
    instance                  { mode: single | multiple, label }: whether an account may hold
                              several, and what one is called (a channel)
    infra                     an infra template: the name it provides
  config                    the initial config of an instance
  use                       who may make an instance, and how many (the operator's to say)
  provider                  where it is asked (the platform's: on AWS a function)
```

- **The declaration is the provider's own word.** Registering asks the provider what it exposes and keeps the answer; a declaration typed beside the code would drift from it.
- **Its apis are its contract.** A page finds them as it finds a local instance's: `GET /template/openrpc`, `GET /instance/openrpc` answer an OpenRPC document, the same shape as on a desk.
- **A template is the operator's, not an account's.** It is registered at the maintenance door of the subsystem, by a script of the provider's own deployment.

## Metadata every service answers alike

A page learns what a service is without knowing the service:

| asked at the subsystem | answers | the same for |
| --- | --- | --- |
| `GET /registry` | the templates the account may use (with its usage of each), its instances, its infra names | every backend of the service layer, a desk included |
| `GET /template/get`, `/template/openrpc` | a template: its declaration, its apis as OpenRPC | every template |
| `GET /instance/get`, `/instance/openrpc` | an instance: where it came from, its config, its state, its health | every instance |
| `GET /instance/resolve` | which instance a call of a target would go to | every target |

**Health is asked, never assumed.** The subsystem knows whether an instance is enabled; whether it is well is the provider's to say. `GET /instance/get` with `isHealthAsked` asks the provider once and answers what it said.

## Who may use a service

Three questions, each answered in one place:

<!--renderComp=DiagramText-->
```text
may this account use the subsystem at all?     its access rules (the shared config:
                                               access.serviceByName.service), as every
                                               service of the remote backend
may it make an instance of THIS template?      the audience of the template
                                               + an allowance of the account
how many may it hold?                          instanceCountMax of the template, or of an
                                               allowance; one where the template says single
```

**The audience** of a template is set by whoever runs the backend:

| audience | may make an instance |
| --- | --- |
| `none` | nobody. What a template is when it is registered |
| `account` | every account the subsystem serves |
| `member` | an account that is listed (its user name, its email, its user id) or holds a listed role |

**An allowance of the account comes over it**, as for [the templates of a vault](../../template/doc/README.md#who-may-and-how-many): an account admin gives one account a template it is not listed for, takes one away, or another number of instances.

```yaml
# the allowances of one account
service/livestream:  { isAllowed: true, instanceCountMax: 3 }   # this template
service/*:           { instanceCountMax: 1 }                    # every template
```

- **A role of a product opens a service the same way it opens the product.** A template whose audience lists the role `product-livestream` is used by whoever registered at a way in of that product: the sign-up policy gives the role, and the role is in the audience. Nothing of the service knows the product.
- **What an account may is kept with the account; what it holds is counted where it is held.** The subsystem counts the instances of the account when it is asked, and every template answered to an account says `usage: { isAllowed, instanceCount, instanceCountMax }`.
- **A template an account may not use is not shown to it.** Its instances made before stay, and work.

## One instance, or several

A template says whether an account may hold several instances of it (`expose.instance.mode`):

| mode | an account holds | for |
| --- | --- | --- |
| `multiple` (when absent) | as many as `instanceCountMax` allows, each with its name, its config and its own state | a service whose instances are independent things: a channel, a queue, a store |
| `single` | one at most | a service that is one thing per account: its settings, its inbox |

- **Instances of one account are served independently**: a provider keeps what it holds under the instance, never under the account alone. Two channels of one account are two engines, two keys, two histories.
- **A page names the instance it means**, by its id. A page that relies on a single-mode template names the template, and the subsystem answers the one instance.
- **An instance is made at once**: a name of its own when none is given, in the word the service has for one instance (`Channel`, `Channel 2`), the config of the template. What a form would ask is changed afterwards, where it is shown.

## A call

<!--renderComp=DiagramText-->
```text
POST /api/call { target: { serviceId }, api: "sessionStart", params: { durationMinute: 90 } }
  -> the account of the request (its token)                         -7, -8
  -> the instance: one of this account's                            -3
  -> enabled, its template still registered                         -4
  -> the api: declared, answered to a page                          -3, -8 callerNotAllowed
  -> the parameters checked against the declaration                 -1
  -> the provider asked, as that instance, with the caller:
     { kind: page, user: { userId, userName, roleList } }
  -> its answer is the answer: { code, message, data }
```

- **The caller is set by the subsystem**, never by the request: who signed in, or which instance calls. A provider reads the account of a call from there, and from nowhere else.
- **A target names an instance, a template or an infra name**: `{ serviceId }`, `{ templateId }` / `{ templateName }` (the one instance of the account, or its oldest), `{ infra: name }`.
- **An api answered to anybody** says so (`callerKindList` holds `public`), and is asked at `POST /public/api/call` without an account: a viewer with a link, a machine of the service reporting in. Such an api checks what it is handed itself; the subsystem only finds the instance.
- **A long api is a job**: an api declared `async` answers its job at once, and `GET /job/get` says how it goes.
- **A service calls an infra service through the subsystem**, by name, as the instance it is: the subsystem checks that the name is in its dependency list and routes it to an instance of the same account.

## How a doc page relies on a service

A doc page never names where a service runs. It says two things in its own files, and the page resolves them:

```yaml
# .doc-page/service.yaml
backendList:                    # where services are asked: one address for all of them
  - id: cloud
    type: remote-service.subsystem # the type this package brings
    label: Cloud
    config: { url: https://… } # the subsystem
    auth: { provider: frontend:w6… }   # who signs in
requireList:                    # what the doc page relies on, by the name of a template
  - template: livestream
    backend: cloud
    isRequired: true
    note: the channels of the portal Livestream
```

<!--renderComp=DiagramText-->
```text
the doc page says              the page finds                       a component gets
  a backend "cloud"       ->   its type (this package), a client    the backend, the instances
  it relies on            ->   the template at that backend,        of the account, and calls
  "livestream"                 the instances of the account         them by their ids
                               or why not: signed out, not allowed,
                               no instance yet (make one)
```

- **One address, whatever the service.** The page knows the subsystem, as it knows a storage point. A second service the page relies on is one more line of `requireList`, and nothing of the page changes when a provider moves.
- **The requirement is checked where it is shown**: the Services tab of the page lists every backend and every requirement with its state, and a console says the one thing to do (sign in, ask for the role, make the first instance).
- **A template of a doc page carries both.** A workspace published as a [template](../../template/doc/README.md), or placed as a [product](../../product/doc/README.md), is made on the backend whose subsystem it names, so the file is copied as it is; every account that opens the page has instances of its own.
- How the page reads the file, what a backend type is and what a component is handed: [service backends of a page](../../../main/doc_page_impl_service_dashboard.md#service-backends-of-a-page).

## A backend service subsystem in a doc page

This package (`remote-service`) is the page side of the subsystem. It brings two things, for two sorts of doc pages:

| a doc page that | names the subsystem as | and gets |
| --- | --- | --- |
| **relies on a service** (the console of an app) | a **service backend** of its service layer: the type `remote-service.subsystem`, in its `.doc-page/service.yaml` | the instances of the account, and the calls to them, through the service layer of the page |
| **manages a subsystem** (a management center) | a **frontend object** of the type `remote-service.service` | the console and the portal **Services** |

**The backend type** (`service-backend-type.yaml`: `remote-service.subsystem`) is how the service layer of a page reaches a subsystem ([service backends of a page](../../../main/doc_page_impl_service_dashboard.md#service-backends-of-a-page)). Its config is `{ url }`, and `auth.provider` names who signs in. The page then asks the subsystem as it asks the backend of a desk: the same calls, the same shapes; an instance is answered as the instance itself, an async api as its job.

**The object** keeps nothing of the subsystem: where it is reached and with which session, in the metadata of its entry.

```yaml
name: Services
type: remote-service.service
metadata:
  remoteService:
    url: https://service.example.com           # GET {url}/status says what it is
    authProvider: frontend:w6vm0oggqtz         # the auth provider whose session it is used with
```

### The console

The mode `console` of the object, and its portal `manage` (**Services**) in the whole window: what the account holds at the subsystem, walked by its places. Its frame, its tables and its dialogs are those of every console of the remote backend ([remote-console](../../console/doc/README.md)).

<!--renderComp=DiagramText-->
```text
/                         Templates ─► Instances ─► Actions, with how many; the templates the
                          account may use (New makes an instance at once), its instances
/template                 the templates
/template/{templateId}    one template: its name, its kind, who may use it, the usage of the account;
                          then its apis as its script declares them | the settings of an instance |
                          the instances the account made of it
/instance                 the instances
/instance/{serviceId}     one instance: Enabled | Disabled, what it was made of; then its settings
                          (a draft, saved once) | the apis of its template (a click calls one) |
                          its health (what its provider says it holds that costs now)
/infra                    the infra names of the account, and where each is routed
/action                   the jobs of async apis
```

- **An instance is made at once**, named by the subsystem, and opened: its name and its settings are changed where they are shown.
- **The state of an instance is a state, not a button**: Enabled | Disabled, the one it is in marked; a click on the other asks first, since disabling stops what the instance runs.
- **The settings are the config of the instance**, drawn from the keys its template declares: a text typed, a number dragged or typed, a switch. Nothing is written until Save, which writes the whole config once.
- **A click on an api of an instance calls it**, as the account signed in, with parameters typed as json; its own answer is shown as it is. An api that is not answered to a page says so, and is not called.
- **Who may use a template** is set from its place by an account the subsystem serves at the level `system`: the audience, the accounts and roles listed, the number of instances. Who is listed is read for that account only; everybody else sees that it is a list.
- **Removing an instance** says what it means first: its provider is asked to let go of everything, and an instance whose provider did not let go stays.

On this machine: `python3 local_serve.py --seed` in `@aws_oa/_doc_page_service` serves a subsystem in memory, and [the console of this machine](console.md) is an object of this doc page that names it.

### Files

```text
doc-package.yaml, type.yaml       the package; the type remote-service.service (mode console, portal manage)
service-backend-type.yaml         the service backend type remote-service.subsystem
comp-mdx/backend/                 service-backend-subsystem.js: the driver of the backend type
comp-mdx/console/                 ServiceApi.js (the client of the contract; serviceCall, publicCall),
                                  ServiceStore.js, ServiceNav.js, ServiceConsole.jsx (the spec), the places
                                  (ServicePlaceTop, ServicePlaceTemplate, ServicePlaceInstance), ServiceDialog.jsx
comp-mdx/portal/                  the portal Services
```

## What a provider keeps, and what the subsystem keeps

| | kept by | why |
| --- | --- | --- |
| that an instance exists, its name, its config, its template | the subsystem | a page lists and manages instances without asking any provider |
| what the instance holds (rows, files, what it started) | its provider | only the service knows what its state means |
| who may use the template | the subsystem (audience) and the accounts (allowance) | one answer for every service |
| the resources that cost | the provider | it starts and releases them, and says so in its health |

- **Making an instance asks the provider first** (the hook `onCreate`): an instance the provider could not make is not kept.
- **Removing an instance asks the provider to let go** (`onStop`, then `onDestroy`): what it started is stopped, what it kept is removed. An instance whose provider did not let go stays, and says why.
- **A provider that is gone leaves its instances listed** and their calls answered `-4`: nothing is removed by a deployment going away.

## A walk through: a livestream

A person streams from OBS to viewers. The machine that takes the stream in and hands it out costs by the hour, so it runs only while a stream is on air.

1. **Whoever runs the backend** deploys the livestream provider (`@aws_oa/livestream`) and registers its template `livestream` at the subsystem: mode `multiple`, audience the role `product-livestream`.
2. **A doc page** brings the console: a portal of a package, whose `service.yaml` says the backend and that it relies on `livestream`. The page is placed as a product whose sign-up policy gives the role.
3. **A person** registers at the product, opens the portal and makes a channel: an instance, made at once. The provider gives it a stream key.
4. **Going on air** is one call (`sessionStart`): the provider starts a machine for this instance, and ends it when the person stops, when the time is up, or when nothing was sent for a while.
5. **The console shows the stream** it started, from the same instance, and gives a link to viewers, who are let in by an api answered to anybody.

What is whose:

| | kept by | whose |
| --- | --- | --- |
| the template and who may use it | the subsystem | the operator's |
| the channel: its name, its settings | the subsystem: an instance row | the person's |
| its key, its links, its sessions, the machine on air | the provider | the person's, under that instance |
| the console | a release of the product | the operator's, seen by everybody let in |

## What is left for later

- **A provider that is not a function of the same platform account** (a server of one's own, another cloud): the binding has a kind for it, the subsystem has one door.
- **Progress of a job** reported while it runs; a job answers queued, running and done.
- **A storage infra service of the cloud** (a store per consumer instance, with versions): providers keep their state in tables of their own until there is one.
- **Sharing an instance** with other accounts (a channel run by two people).
- **Dashboards of a template** served from a cloud: the pages of a remote service are components of a package.
- **Keys of the subsystem**: a program calling an api of an instance with a key of the account.
- **The check of a deployment reading what a doc page relies on**, so a workspace that names a template the backend lacks is said before it is placed.
