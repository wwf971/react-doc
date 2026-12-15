<!-- The contract of the backend service subsystem of the remote backend of react-doc: what a backend answers to a page (its routes, shapes and codes), and what a provider answers to the subsystem (the provider contract). It names no platform. The concepts: README.md. On a desk the same routes are answered by the service backend of the page (main/doc_page_impl_service_backend.md#backend-api); what differs is said here. On AWS: ../../aws/remote-service-aws.md, @aws_oa/_doc_page_service. -->

# The Service Contract

Two contracts, one each side of the subsystem:

<!--renderComp=DiagramText-->
```text
a page  ── the routes below (https, a credential) ──►  the subsystem  ── the provider contract ──►  a provider
```

## Request rules

As for every service of the remote backend ([what the subsystems share](../../README.md#what-the-subsystems-share)):

- A route has no variable part. `GET` takes a query, `POST` a json mapping. Every answer is `{ code, message, data }`.
- A request carries the credential of the auth layer (`Authorization: Bearer …`), the zone of the reader (`timeZone`, `"+09"`), and the client instance where the status names its header.
- Ids are made by the backend. A time is a text with its zone (`20261207_10300000+09`).

| code | http | means |
| --- | --- | --- |
| `0` | 200 | done |
| `-1` | 400 | a bad request, or the api failed |
| `-2` | 409 | a conflict: a name taken, a thing busy, changed meanwhile |
| `-3` | 404 | not found: the route, the template, the instance, the api, the job; `data.reason` `channelOff`: this backend has no channel |
| `-4` | 409 | not ready. `data.reason`: `disabled`, `error`, `creating` (the instance), `templateGone` (its template is no longer registered), `templatePaused` (whoever runs the backend paused its template), `providerUnreachable`, `infraUnavailable` (an infra name the call depends on has no ready instance), `channelClosed` (the channel a call names is not open) |
| `-6` | 504 | the provider did not answer in time |
| `-7` | 401 | nobody is signed in, or the session is not accepted. `data.reason` `wayNotAllowed`, `mfaStepUpRequired`, `mfaSignInRequired`: what [an app asks](#what-an-app-asks) of the session (the page steps up and asks again). At [the link door](#the-link-door), `data.reason`: `linkUnknown`, `linkRevoked`, `linkExpired` |
| `-8` | 403 | refused. `data.reason`: `roleRequired`, `mfaSetupRequired`, `accountDisabled` (the access rules, and [what an app asks](#what-an-app-asks)), `audience` (the account may not use the template), `callerNotAllowed` (the api is not answered to this caller), `dependencyNotDeclared`, `maintainDoorOnly`, `levelRequired` (a service at the door between subsystems handed no level where an app asks something); at [the link door](#the-link-door) `linkNotAllowed`, `linkReadOnly`, `linkMfaRequired`, `linkDoorOff` |
| `-10` | 413 | a limit. `data.limit`: `instanceCountMax` (of this template, for this account), `single`, `accountInstanceCountMax` (of every template together), `actionOpenCountMax`, `paramSizeMax`, `configSizeMax`; at the maintenance door `templateCountMax`, `exposeSizeMax`, `templateMemberCountMax` |
| `-11` | | stopped by the page itself: what a client answers a listened call it gave up (never sent by a backend) |

**Against the backend of a desk.** The routes and the shapes are the same; three codes are numbered otherwise there, because nobody signs in on a desk ([backend api](../../../main/doc_page_impl_service_backend.md#backend-api)):

| means | a desk | the subsystem |
| --- | --- | --- |
| the caller may not call the api | `-2` | `-8` `callerNotAllowed` |
| an infra service the call depends on is unavailable | `-7` | `-4` `infraUnavailable` |
| the backend was not reached | `-5` | `-9` (said by the client) |

A component written for both reads `data.reason` where it has one.

## Who is served

- **The access rules** of the subsystem (`access` of `GET /status`: `use`, `system`) say which accounts it serves, as for every service ([Access](../../config/doc/README.md#access)). Its name in the shared config is `service`.
- **The level `system`** is asked by what changes what other accounts find: the audience of a template.
- **Who is listed is answered to whoever may change it.** `use.nameList` and `use.roleList` of a template are answered whole by `GET /template/get` to an account served at the level `system` (and at the maintenance door, with the binding of its provider as `provider`). Everywhere else they are left empty: who else may use a template is no account's to read. `audience`, `instanceCountMax` and `usage` are answered to every account that sees the template.
- **Per template**: the audience and the allowances ([who may use a service](README.md#who-may-use-a-service)).
- **Per app**: what an app asks of the session that reaches its data ([below](#what-an-app-asks)).
- Three sorts of routes: answered to anybody (`/status`, `/public/api/call`), to an account the subsystem serves (everything else), and at the maintenance door only (`/maintain/…`).

### What an app asks

An **app** of the shared config (`access.appByName`: [apps](../../config/doc/README.md#apps)) may name templates of the subsystem as its data (`data.templateList`). **An instance of such a template is that app's, and so is every call to it**: whoever reaches it meets what the app asks of a session (a way it began, a second factor), at every door, at every request (never once for an instance: what the app asks may change while it lives).

| asked of the session behind the request | not asked |
| --- | --- |
| `/instance/create` (and an instance provisioned for what another requires, or for a subsystem), `/api/call` (an api of an instance, an api of the account asked by the name of the template, a call at the door between subsystems), `/job/get` (a job keeps the answer of a call), `/instance/get` with `isHealthAsked`, `/instance/update`, `/instance/enable`, `/instance/delete` | what a list says of an instance (`/registry`, `/overview`, `/instance/list`, `/infra/list`, `/instance/get` and `/instance/resolve` without its health): its name, its template, its state. A template itself (`/template/get`): it is every account's, no app's data |

```text
a call of an instance of a template an app names
  -> the rules of the subsystem, the route, the api, the link        (as below)
  -> what the app asks, of the session behind the request:
       a page              its session                               -7 wayNotAllowed | mfaStepUpRequired | mfaSignInRequired,
                                                                     -8 mfaSetupRequired (data: factorList, way,
                                                                     isAuthenticatorSet, isAuthenticatorAtSignIn, app)
       a link              the session that issued it                -8 linkMfaRequired (data: app)
       an instance, a subsystem (the door between subsystems)
                           the level it hands over (args.level)       as that session would be answered;
                                                                     none handed over: -8 levelRequired
       anybody (/public/api/call)   nobody signed in                 -7 mfaSignInRequired (data: app)
       the maintenance door                                          nothing is asked
  -> the provider asked, with the level and the apps (the provider contract), so it asks the same of what it keeps
```

- **The requirement follows the data**: an instance of an app is asked the same whichever page, link or instance reaches it. A template no app names asks nothing more than the subsystem.
- **A refusal of a provider is passed back unchanged** (its code, its `data`): an object of an app's type, a conversation of an app's doc page, refuse the same way at the service that keeps them, and the page steps up and asks again.
- **The apps are read while the subsystem runs**, like the rules: a change holds within about a minute. Apps that do not read are a failure (`-1`), never "nothing asked".

## Shapes

```text
template = { templateId, name, kind: app | infra, description,
             versionId, versionList: [{ versionId, time, note }],
             config,                       the initial config of an instance
             expose,                       the declaration (below)
             infraName,                    an infra template: the name it provides, else ""
             provision: manual | auto,     an infra template: made by the subsystem when required
             use: { audience: none | account | member, nameList, roleList, instanceCountMax },
             usage: { isAllowed, instanceCount, instanceCountMax },     for the account asking
             status: ready | error, message,
             state: active | paused, stateNote, timeState,   whether its instances are served (#a-template-paused-a-service-ended)
             module: { url, version, entry, container, module, entryUrl } | null,    (#the-module-of-a-template)
             timeCreated, timeRegistered }
instance = { serviceId, name, description, kind,
             isEnabled, status: ready | disabled | error | creating, message,
             template: { templateId, name, versionId },      what it was made of: a record
             templateState: current | newer | gone,          how that template stands now
             isTemplatePaused,                               its template is paused: its calls are refused meanwhile
             config, dependencyList: [{ name, isRequired, onUnavailable }],
             dependencyStatusList: [{ name, status: available | unavailable | notProvided, serviceId }],
             infraName, provision,                           as on a desk
             health: healthy | degraded | unhealthy | "", healthMessage,    when asked (isHealthAsked)
             resourceList: [{ kind, label, state, timeSince, note }],       when asked: what it holds that costs now
             actor, timeCreated, timeUpdated }
infra    = { name, serviceId, status: available | unavailable | notProvided, isRouteExplicit,
             providerList: [{ serviceId, name, status, isProvisioned }],
             consumerList: [{ serviceId, name, isRequired }],
             templateList: [{ templateId, name, provision }] }
job      = { serviceId, jobId, api, status: queued | running | done,
             progress, progressMessage, timeQueued, timeStarted, timeDone,
             result }                      the call's own { code, message, data } once done
target   = { serviceId } | { templateId, versionId? } | { templateName } | { infra: name }
caller   = { kind: page | service | kernel | public,
             user: { userId, userName, roleList, levelList, link? } | null,     null for public. levelList: the
                                                    levels of the access rules the subsystem serves the
                                                    account at (use, system), as it read them at the call.
                                                    link: { linkId, permission: read | edit, app }, for a call
                                                    made by an account link (#the-link-door); absent: a session
             serviceId,                    the calling instance, for kind service
             system?,                      the calling subsystem of the backend, in its place (#a-subsystem-that-relies-on-a-service)
             clientInstanceId, chain: [serviceId],
             level? }                      the level of the session behind the call, in the provider contract
                                           only (#what-an-app-asks): { way, factorTimeByName, isAuthenticatorSet,
                                           isAuthenticatorAtSignIn, via? }; absent at the maintenance door
```

**`expose`** is what a service script exposes, normalized as on a desk ([what a service script exposes](../../../main/doc_page_impl_service_backend.md#what-a-service-script-exposes)): `meta`, `apiList`, `configDefineList`, `dependencyList`, `infra`, `instance`, `lifecycle`, `hookList`, and what the script adds of its own. Two things of it matter only here:

- **`instance`**: `{ mode: single | multiple, label? }`. `multiple` when absent. `label`: what the service calls one instance (`Livestream`): what a new one is named after.
- **`callerKindList`** of an api may hold **`public`**: answered to anybody, at `/public/api/call`. An api that does not hold `page` is never answered to a page.
- **`scope`** of an api says whom it is answered for: `instance` (one instance, the one a call names; what an api is when it says nothing) or `account`: the account behind the call, whether or not it holds an instance ([an api of the account](#an-api-of-the-account)). A script says so (`@api(..., scope="account")`). An account api is `sync`, and never holds `public`: a call without an account has none to be answered for.
- **`linkAccess`** of an api says what an account link may ask of it: `read`, `edit`, `none` ([the link door](#the-link-door)). A script opens an api to links by saying so (`@api(..., linkAccess="read" | "edit")`). **An api that says nothing is `none`**, a query and a command alike: a service that has not said how it keeps a link inside its app answers no link. A stream api says `edit` or `none`. A template registered before links says nothing, and every api of it is `none`.
- **The caller kinds are those of the service layer**, so a script declares them once for a desk and a cloud. `kernel` is how a script names the runtime that hosts it: here, the subsystem itself (a hook, a health it asks).

**An infra name is `available`** when it is routed to an instance that is ready, **`unavailable`** when the instance it is routed to is disabled or in error (there is a provider: no second, empty one is made to hide it), **`notProvided`** when no instance of the account provides it.

**A job is `done` when the provider answered**, whatever it answered: its `result` is the api's own answer, a refusal included. A job that never reached an answer (its instance was removed meanwhile, its worker is gone) is `done` too, with a `result` that says so (`-1`, `-6`). `progress` is 0, then 1.

**An api is `sync`, `async` or `stream`** (`execution` of its declaration). A stream api emits frames while it makes its answer ([a call that is listened to](#a-call-that-is-listened-to)); where nobody listens it is an async api.

**`dashboardList`, `compList`, `libraryList`, `dashboardRemote`** are kept as declared: the panels, the further components and the libraries of the federated module a template may bring ([the module of a template](#the-module-of-a-template)). A **library** is an export that is no component: code a page runs to work the service (`{ id, export, label, description }`).

What a desk has and the subsystem has not: `execution.mode: resident` (nothing runs between calls), and a module per instance (here every instance of a template shares the module its provider registered).

## Routes of an account

```text
GET  /status                     { service, contractVersion, auth, access, limit, clientInstanceHeader, key,
                                   channel: { isOn, pingIntervalSec },
                                   subsystem: { templateCount, providerKindList } }                    (anybody)
GET  /registry                   { account, templateList, instanceList, infraList, status }
GET  /overview                   the same, with { actionList, actionOpenCount, actionCount }: what a console reads
GET  /account                    { account: { userId, userName, instanceCount, instanceCountByTemplate } }

GET  /template/list              { templateList }                          those the account may use, or holds an instance of
GET  /template/get      ?templateId= | templateName=                     { template }
GET  /template/openrpc  ?templateId= | templateName=                     the apis as an OpenRPC document
POST /template/use/set  { templateId, use: { audience?, nameList?, roleList?, instanceCountMax? } }   { template }   (level system)
POST /template/state/set { templateId | templateName, state: active | paused, note? }                 { template }   (level system)

GET  /instance/list     ?templateId= | templateName=                     { instanceList }
GET  /instance/get      ?serviceId= &isHealthAsked=                      { instance }
GET  /instance/openrpc  ?serviceId=                                      the apis of its template as it is now
GET  /instance/resolve  ?serviceId= | templateId=&versionId= | templateName= | infra=    { instance }
POST /instance/create   { templateId | templateName, name?, description?, config? }     { instance }
POST /instance/update   { serviceId, name?, description?, config? }                     { instance }
POST /instance/enable   { serviceId, isEnabled }                                        { instance }
POST /instance/delete   { serviceId, isForced? }                                        { serviceId }

GET  /infra/list                                                         { infraList }
POST /infra/route       { name, serviceId | "" }                         { infra }

POST /api/call          { target, api, params, listen?, secret? }
                                                     a sync api: its own answer; an async or a stream api: { job }
GET  /job/get           ?serviceId= &jobId=          { job }
POST /channel/open      {}                           { channel: { channelId, ticket, url, timeExpire, pingIntervalSec } }
GET  /action/list, /action/get                       the actions of the account (its jobs), as every service
```

**`/instance/create`**

```text
the template: registered, ready                                   -3
the account may use it (audience, allowance)                      -8 audience
it holds fewer than it may                                        -10 instanceCountMax | single
the name: the one given, else what the template calls an instance (expose.instance.label, else its
  label) with the first free number;
  free among the instances of the account                         -2
the config: the template's, with the given one over it, checked against configDefineList   -1
its required infra names: provided, or provisioned now (a template with provision auto
  the account may use), else                                      -4 infraUnavailable
the instance row written, in the status creating, with the template { templateId, name, versionId }
the provider asked: onCreate, then onStart                        its refusal is the answer; the row is removed again
the instance is ready
```

**The row is written before the provider is asked.** A provider that made something for an instance and was never heard of again (its answer lost, the request ended) leaves an instance the account sees, in `creating`: its calls answer `-4 creating`, and removing it asks the provider to let go like any other. Nothing a provider made is left behind without a row that leads to it.

**`/instance/update`**: a name (free among the account's), a description, a config (the whole mapping, checked: a key left out has its default again, a key the script does not declare is kept). The provider is told nothing: every call hands it the config as it is then. The config of an instance whose template is gone is not changed (`-4 templateGone`).

**`/instance/enable`**: `false` asks the provider `onStop` (what the instance runs is stopped), then the instance answers `-4 disabled`; `true` asks `onStart`.

**`/instance/delete`**: asks the provider `onStop`, then `onDestroy`. Its refusal is the answer, and the instance stays, in `error` with the reason (enabling it again asks `onStart` and clears the error). An instance whose template is gone is removed without asking. `isForced` is read at the maintenance door only: removed whatever the provider says. The explicit routes that named the instance go with it.

**`/instance/resolve`** and a target

| target | the instance |
| --- | --- |
| `{ serviceId }` | that instance of the account |
| `{ templateId }`, `{ templateName }` | an instance of the account made of that template: a ready one first, then the oldest |
| `{ templateId, versionId }` | one made at that version |
| `{ infra: name }` | the instance the name is routed to for this account: the explicit route, else a ready provider, one a person made before one the subsystem provisioned, the oldest first |

**`/api/call`**: [a call](README.md#a-call). The parameters are checked against the declaration before the provider is asked. A sync api is answered when the provider answered, or `-6`. An async api, and a stream api, answer `{ job }` at once. Parameters too large for one row are kept in pieces (`limit.paramSizeMax` is what one call may carry).

### An api of the account

A service may keep something for an account beside its instances: templates of its own to make an instance from, what an instance may be set to. An api that reads or changes it says `scope: account`, and is **answered for the account, as no instance**:

```text
POST /api/call { target: { templateName: "livestream" }, api: "templateList", params: {} }
  -> the account of the request                                       -7, -8
  -> the template: registered                                         -3
     not paused                                                       -4 templatePaused
  -> the account may use it (audience, allowance: as for making an
     instance), or holds an instance of it                            -8 audience
  -> the api: declared, answered to this caller, to a link that asks  -3, -8 callerNotAllowed, -8 linkNotAllowed
  -> the parameters checked against the declaration                   -1
  -> the provider asked, with no instance (the provider contract)
  -> its answer is the answer
```

- **A target that names the template needs no instance**, and none is looked for: `{ templateName }`, `{ templateId }` (a `versionId` beside it narrows instances, and is not read). An account that holds none is answered, and none is made for it.
- **A target that names an instance works too** (`{ serviceId }`, `{ infra }`): the instance is found and must take calls as for any api (`-3`, `-4 disabled`), and the call is then carried the same way. **The provider is told no instance whichever target named it**, so a script cannot come to depend on which instance carried the call.
- **An account that lost the audience keeps what it has**: one that holds an instance of the template is answered, as it still sees the template.
- **An api of an instance asked by the name of its template is unchanged**: the one instance of the account, or its oldest; `-3` when it holds none.
- At the door between subsystems an instance asks it the same way, as a service (`caller.kind: service`); it is not answered at `/public/api/call`.

## A call that is listened to

A **stream api** emits **frames** while it makes its answer: the words of a model as they are written, the lines of a log. A page reads them over the **channel** of the backend, a websocket it keeps open; the call itself is made over https like every call, and only what comes back takes the other way.

<!--renderComp=DiagramText-->
```text
POST /channel/open                                  { channel: { channelId, ticket, url, … } }
the page opens  {url}?ticket={ticket}               the ticket opens one connection, once, within a minute
POST /api/call { target, api, params,
                 listen: { channelId, callId } }    { job }: the call is a job, as for an async api
   ◄── { code: 0, data: { kind: "frame", callId, frameList: [frame, …] } }     as they are made, a few at once
   ◄── { code: 0, data: { kind: "end", callId, jobId, result: { code, message, data } } }   the api's own answer
the page sends { action: "ping", requestId } while it is idle
   ◄── { code: 0, data: { kind: "answer", action: "ping", requestId } }       every channel.pingIntervalSec: an idle connection is closed
```

- **`callId`** is the page's own name for the call: what tells the frames of one call from those of another on the same channel. A channel carries any number of calls.
- **A frame is whatever the api emits** (a mapping); the contract of the service says what. The order of the frames of one call is kept.
- **The end carries the answer.** A page that listens needs no `/job/get`; one whose channel broke reads the job, which holds the same answer (and no frame).
- **Nobody listens: the api runs all the same**, as an async api. A backend without a channel (`channel.isOn` false; `listen` answers `-3 channelOff`) is called without `listen`.
- **A channel is one account's.** `listen` names a channel of the account that calls, one that is open; any other is answered `-4 channelClosed`: open a new one and call again.
- **Giving up.** A page that no longer wants an answer closes its channel. The provider learns it at its next frame and may stop (`context.stream_is_listened`); the job ends with whatever the api then answers.

**Frames are not relayed.** The subsystem hands the provider a descriptor of where the frames go, and the provider posts them itself, a few at once, straight to the connection of the page. An instance that calls a stream api of another service hands its own descriptor on ([the door between subsystems](#the-door-between-subsystems)), so the frames of the service that really makes them reach the page in one step, however many services stand between.

## What a call carries that is kept nowhere

`secret` of `/api/call` is a small mapping a page sends beside the parameters: a key of the person's own that the service asks somebody else with. It is handed to the api (`context.secret`) and, when the api says so, on to the service it calls; **it is written into no row and no log**: not into the job, not into the action, not into the parameters kept for a job. A job carries it to its worker in the event that starts the worker, and nowhere else.

- At most 4000 characters of json (`-1`). A service documents the keys it reads (`apiKey`).
- A service that keeps what it was sent (a conversation) keeps the parameters, never the secret: that is why it is no parameter.

## The module of a template

A template may bring a **federated module**: its panels (`dashboardList`), further components (`compList`) and libraries (`libraryList`), built once by its provider and served at an address a page loads it from.

```text
expose.dashboardRemote = { entry, container, module }     what the build is called (remoteEntry.js, the name of
                                                          its container, the module it exposes): declared by the script
template.module        = { url, version? }                where it is served: said by whoever registers the template
answered               = { url, version, entry, container, module, entryUrl }     entryUrl = {url}/{entry}?v={version}
```

- **The address is said at registration, at the maintenance door**: a module is code a page runs, so only whoever runs the backend says where one comes from. `url` is https (http on a desk), and answers a page of any origin (a module is imported in cors mode).
- **`version` names the build.** A page loads a module once per `entryUrl`; a new build under a new version is a new address, and a page that is open keeps the build it loaded.
- **The page shares** `react`, `react-dom`, `mobx` and `mobx-react-lite` with the module; a module bundles everything else it uses ([Dashboard module](../../../main/doc_page_impl_service_dashboard.md#dashboard-module)).
- **A panel is drawn with the props of a dashboard** (`{ data, config, onEvent }`: [Dashboard props](../../../main/doc_page_impl_service_dashboard.md#dashboard-props)), wherever it is drawn: in a document, in the Services tab, in the console of the subsystem ([README.md#the-console](README.md#the-console)).
- **A library is handed to a component by the service layer of the page**: `serviceStore.handleGet(target).libraryLoad(libraryId)`. A service that brings its own client code this way (a harness) is updated without any page being built again.

## A template paused, a service ended

- **Paused** (`POST /template/state/set`, the level system; `/maintain/template/state/set`): every call of its instances answers `-4 templatePaused`, and no instance is made of it. Nothing is removed: an account still reads, disables and removes what it holds. `active` serves again. The state is kept with its history (who, when, why).
- **Ended** (`POST /maintain/template/terminate`, the maintenance door only): the template is paused, every instance of every account is let go by the provider (`onStop`, `onDestroy`) and removed, the provider is asked to clear what it still keeps (the op `clear`), and the template leaves the registry. One request lets go as many instances as fit in its time and answers how many are left; asked again, it goes on. An instance its provider does not let go stops it (`refusedList`), unless `isForced`.

## Routes answered to anybody

```text
POST /public/api/call   { serviceId, api, params }      the api's own answer
```

- The instance is named by its id (`-3` for none), and must be enabled (`-4`). The api must hold `public` in its `callerKindList` (`-8 callerNotAllowed` otherwise, and for an api that does not exist: nothing tells the two apart).
- The caller is `{ kind: public, user: null }`. **The api decides whom it answers**, from what it is handed (a link and its passcode, a token of a machine).
- Only sync apis. The rate of this route is limited apart from the others.

## The link door

Whoever holds an **account link** uses one app as the account that issued it, without signing in, reading only or reading and changing ([Account links](../../account-link/doc/README.md)). A page that was opened by one asks the routes of an account **below `/l/`**, with the token of the link in the place of a credential:

```text
POST {url}/l/api/call        Authorization: Link {token}

GET  /instance/resolve, /instance/get, /template/get, /job/get     read   what a page needs to find an instance and
                                                                           the module of its template
POST /api/call                                                      read   the api decides (linkAccess)
POST /channel/open                                                  edit   what a stream api is listened to on
any other route of an account, every route of the maintenance door  never  -8 linkNotAllowed
```

- **A request there is read as one of a link, never of a session.** The link is read first (`-7` `linkUnknown`, `linkRevoked`, `linkExpired`, whatever it asks), then its account: not disabled (`-8 accountDisabled`), the roles it holds now, the access rules of the level `use` as for a session (`-8 roleRequired`), and, where a rule asks MFA or the account must use it, that the session that issued the link had passed it (`-8 linkMfaRequired`). Then the route: one listed above (`-8 linkNotAllowed`), for a permission the link gives (`-8 linkReadOnly`).
- **A link is served where the session that issued it was.** A link keeps the level of that session (how it began, the factors it had passed); where [an app asks](#what-an-app-asks) more of the data a call reaches (an instance of its template, an object, a conversation of it at the provider), that level is asked: `-8 linkMfaRequired` (`data.app`) when it does not meet it, since nobody holding a link is asked a code. A link of before, which kept no level, is read as having begun with the password and passed the authenticator where it says `isMfaPassed`.
- **An api answers a link only where its service said so** (`linkAccess` of its declaration: `read`, `edit`). The subsystem refuses a call the link does not give before the provider is asked: `-8 linkNotAllowed` for an api its service did not open to links (nothing said, or `none`: what is of the account itself), `-8 linkReadOnly` for one opened for `edit`, asked by a link that only reads. A stream api is asked by a link that gives `edit`. So a service that knows nothing of links is closed to them, with no change to it.
- **The caller says the link**: `caller.user.link = { linkId, permission, app }`, beside the account it acts as, with `levelList: ["use"]`: a link is never served at the level `system`. A provider keeps a link inside its app: whatever it files under a key of a doc page, it answers a link only what is filed under `link.app`.
- **A link makes, changes, enables and removes no instance, and sets nothing of a template.** It reads no registry and no list: it finds an instance by a target (`/instance/resolve`), and the template of that instance by its id (`/template/get`).
- **A link reads the jobs of the calls made with it** (`/job/get`; `-3` for a job of its account's own session, or of another link). How an instance is (`isHealthAsked`) is its account's to ask (`-8 linkNotAllowed`). A call is listened to (`listen`) by a link that gives `edit`; one that only reads calls without, and reads the job (`-8 linkReadOnly` otherwise).
- **What is answered to anybody is answered there too** (`/status`, `/public/api/call`), without a link being read. `GET /status` says whether the backend opens the door: `link: { isLinkDoorOn, pathPrefix: "/l" }`; one that does not answers `-8 linkDoorOff`.

## The maintenance door

The routes of an account, asked as an account by whoever runs the backend, and these:

```text
POST /maintain/template/register   { template: { name, kind?, description?, config?, provision?, note?, module? },
                                     provider: binding, use? }             { template, isNew, isVersionNew }
POST /maintain/template/use/set    { templateId | templateName, use }      { template }
POST /maintain/template/state/set  { templateId | templateName, state, note? }   { template }
POST /maintain/template/remove     { templateId | templateName }           { templateId, instanceCount }
POST /maintain/template/terminate  { templateId | templateName, isForced?, budgetSec? }
                                     { templateId, removedCount, refusedList, remainingCount, isRemoved, clear }
GET  /maintain/template/list                                               { templateList }   every template, with instanceCount
GET  /maintain/template/get        ?templateId= | templateName=            { template }       the same of one
GET  /maintain/instance/list       ?templateId= | templateName=            { instanceList }   of every account, with userId
POST /maintain/account/remove      { userId, isForced? }                   { removedCount, refusedList }
```

- **A template is answered whole here**: who is listed in its audience, its `provider`, and `instanceCount`, how many instances every account holds of it.
- **An account that is no account of the request names none**: these routes are asked with an empty user id. The routes of an account are asked as that account, and **whoever runs the backend makes an instance for any account**, whatever the audience says (how many it may hold still holds).
- **`/maintain/account/remove`** asks the provider of every instance to let go (the app instances before the infra instances they use), then removes the routes and the actions of the account. An instance its provider did not let go stays and is listed in `refusedList` (`{ serviceId, name, message }`), and nothing else of the account is removed; `isForced` removes it whatever the provider says.

**Registering**

```text
the provider asked: expose                         its declaration, normalized; one that does not read: -1
                                                   a provider that is not reached: -4 providerUnreachable
the name: the key of a template                    a known name is that template, registered again
its kind: what the declaration says (it provides an infra name, or not); a kind given
  that contradicts it, a known template of the other kind: -1
new: a template id, version 1, use as given, else { audience: none }
known: the declaration compared with the one kept
  the same        no new version
  another         a new versionId, appended to versionList with the note
  its use stays as it is: registering again never changes who may use a template
the binding of the provider, the initial config and provision replaced with those given
module: given, it replaces where the module is served ({} : it brings none any more); absent, it stays
```

- **A binding** says where a provider is asked, and its kind is the platform's: `{ kind: "lambda", functionName }` on AWS, `{ kind: "local", name }` for a subsystem run on a desk. A page never reads it.
- **Removing a template** keeps its instances listed; their calls answer `-4 templateGone`.

## The door between subsystems

A provider asks the subsystem as an instance: an infra service by its name, another instance of the account.

```text
{ kind: peer, userId, method: POST, path: /api/call,
  args: { target, api, params, caller: { serviceId, chain },
          stream?, isWaited?, secret?, level? } }
```

- **A stream api asked by an instance.** `stream` is the descriptor the instance was handed for its own call, handed on as it is: the frames of the callee go where its own go. `isWaited` asks the subsystem to wait for the answer like for a sync api, so the caller reads it where it called. Such a call may take as long as a job: the platform has a door for it that waits that long (on AWS the worker function). Without either, a stream api answers its job, as to a page.
- **`secret`** is handed on only when the calling api says so (`service_call(..., secret=…)`): a service decides what of a secret it was trusted with another service sees.
- `caller.serviceId` must be an instance of that account (`-8 callerNotAllowed`). Its dependency list must hold the infra name of an infra target (`-8 dependencyNotDeclared`). `caller.user` is the account the chain began with, handed on as the provider was handed it.
- **`level`** of the arguments is the level of the session the call works for, handed on as the provider was handed it (`caller.level` of its own event; the frame of the provider sets it, never a script). The subsystem takes it off the arguments, asks it what an app asks of the instance called ([what an app asks](#what-an-app-asks)), and hands it to the callee as its `caller.level`. A call that hands none is refused where an app asks anything (`-8 levelRequired`).
- **A call that began with an account link goes on with it**: `caller.user.link` is handed on unchanged, and the service asked reads it as the first one did. A link that does not read, or one said beside another account than the one of the request, refuses the call (`-8 linkNotAllowed`): it is never carried on as a call of a session, nor at the level `system`. **The service that is asked decides, by its own declaration**: the frame of its provider refuses an api it did not open to links (`-8 linkNotAllowed`), and one opened for `edit` when the link only reads (`-8 linkReadOnly`), whoever handed the link on. The subsystem checks `linkAccess` for the call the link itself makes.
- An instance already in `chain` is refused (`-1`): the call would come back to itself.
- The callee reads the caller as `{ kind: service, serviceId, user }`, with the account the chain began with.
- **A provider reads and calls there, and nothing else**: the routes that read (`/instance/resolve`, `/instance/get`, `/job/get`, `/registry`) and `/api/call`. It makes, changes and removes no instance (`-8 callerNotAllowed`): a person does.

## A subsystem that relies on a service

A service is relied on by a doc page ([how a doc page relies on a service](README.md#how-a-doc-page-relies-on-a-service)) and by another instance (its dependency list). A third consumer is **another subsystem of the remote backend**: a storage service that needs an index for the things of an account. It is no page, since nobody is signed in at it, and no instance, since no account holds it. It asks at the door between subsystems, for the account it works for, and says which subsystem it is.

```text
{ kind: peer, userId, method: POST, path: /api/call,
  args: { target: { infra: name }, api, params,
          caller: { system: name, user?: { userName, roleList } },
          level? } }         the level of the session it works for (as the provider contract's caller.level)
```

```text
the system: one the subsystem is told of                     -8 callerNotAllowed
the target: an infra name that system is said to rely on     -8 dependencyNotDeclared
the account has an instance that provides the name           the call is carried there
it has none                                                  one is made for it, by the rule of a new instance that
                                                             requires a name: a template that provides it with
                                                             provision auto, which the account may use
none can be made                                             -4 infraUnavailable
```

- **A subsystem relies on infra names, and on nothing else.** It names no instance by its id and no template: which instance answers is the routing of the account, as for every infra name.
- **Which subsystem may ask for which name is said to the subsystem** (its config), not by the request. `caller.system` only says which line is meant; who reaches the door at all is the platform's.
- **`caller.user`** is the account as the asking subsystem read it from the session it works for: its roles are what the audience of a template is decided with when an instance is made, since nobody signed in at this door. Its id is always the account of the request.
- **`level`** is the level of that session, as the asking subsystem read it (`{ way, factorTimeByName, isAuthenticatorSet, isAuthenticatorAtSignIn }`, with `via: "link"` for a request of an account link): what [an app asks](#what-an-app-asks) of an instance, and what the provider asks of what it keeps (a document of the index of an app's space), is asked of it. A subsystem that hands none is refused where an app asks anything (`-8 levelRequired`).
- **An instance is made only for what is relied on.** The routes that make, change and remove instances stay closed at this door. What was made says for whom (`provision: { mode: auto, infra, requiredBy }`), and the account sees it, and removes it, like any instance of its own.
- **An account that may not use the template is made none.** The asking subsystem is answered `-4`, and what it wanted the service for is then not served to that account; nothing else of it fails.
- **The callee reads the caller as `{ kind: service, system, user }`**, with no `serviceId`. An api answered to services is answered to a subsystem; one answered to pages only is not.
- The routes that read (`/instance/resolve`, `/job/get`) are asked the same way, and make nothing: a subsystem that only wants to know whether the account has what it relies on asks `/instance/resolve`.

## The provider contract

What a provider answers. The subsystem sends one event, the provider answers `{ code, message, data }`. How an event is sent is the binding's.

```text
{ kind: "service", op: "expose" }
     -> { expose, config }                 its declaration, and the initial config of an instance

{ kind: "service", op: "hook", hook: onCreate | onStart | onStop | onDestroy,
  instance, caller, timeZone }
     -> {}                                  a refusal ends what the subsystem was doing

{ kind: "service", op: "api", api, params, instance, caller, timeZone, jobId?, stream?, secret?, appByName? }
     -> the api's own answer
        stream   where the frames of a stream api go: { kind, endpoint, connectionId, callId }, the
                 platform's to read (on AWS: a connection of the websocket api, posted to by the provider)
        secret   what the call carries that is kept nowhere
        appByName  the apps of the shared config as the subsystem read them for this event (absent: none);
                 with caller.level, what the provider asks of the data it keeps (#what-an-app-asks)

{ kind: "service", op: "clear" }
     -> { isSupported, removedCount }       everything the provider still keeps, of every instance: asked once,
                                            when its template is ended and no instance is left

{ kind: "service", op: "health", instance, caller, timeZone }
     -> { health: healthy | degraded | unhealthy, message, resourceList? }

instance = { serviceId, name, kind, config, isEnabled,
             template: { templateId, name, versionId },
             owner: { userId, userName }, dependencyList,
             timeCreated }                  unix milliseconds: a provider writes a time in the zone of its reader

for an api of the account (scope account), in the place of the instance:
           { serviceId: "", name: the name of the template, kind, config: the initial config of the template,
             isEnabled: true, template: { templateId, name, versionId },
             owner: { userId, userName },   the account the call is answered for
             dependencyList: [], timeCreated: 0 }
```

`timeZone` is the zone of whoever reads the answer (`"+09"`), so a provider answers its times as texts with that zone. A hook the script does not implement (`expose.hookList`) is not sent.

| hook | when | what a provider does |
| --- | --- | --- |
| `onCreate` | once, before the instance is kept | makes what the instance has from its start |
| `onStart` | after `onCreate`, and when the instance is enabled | nothing, for most |
| `onStop` | when it is disabled, and before `onDestroy` | stops what the instance runs: nothing that costs is left running |
| `onDestroy` | once, when it is removed | removes what it kept for the instance |

- **A provider keeps everything per `(owner.userId, serviceId)`**, and trusts both: the subsystem set them.
- **An api of the account runs as no instance**: `context.service_id` is `""`, whatever the event says, and `context.owner` is the account. What it keeps, it keeps under the account alone. The frame refuses any other api, a hook and a health reached without an instance (`-1`).
- **What an app asks of the data a provider keeps.** Every event with a caller carries the level of the session behind it (`caller.level`; absent at the maintenance door) and the apps of the shared config (`appByName`), so a provider reads no shared config of its own. A script asks `context.app_require(kind, value)` where it reaches a piece of data that is an app's by what it is (`type`: an object of a type, `space`, `template`, `docPage`: what is filed under a doc page): the frame raises the refusal, which the subsystem passes back to the page unchanged (`-7 wayNotAllowed | mfaStepUpRequired | mfaSignInRequired`, `-8 mfaSetupRequired`, with `factorList`, `way`, `isAuthenticatorSet`, `isAuthenticatorAtSignIn`, `app`; `-8 linkMfaRequired` for a call of an account link). A caller with no level is asked nothing. `context.app_is_named(kind)` says whether any app names data of a kind (a script that reads something only to ask it skips the read). A call the script makes on hands the level on (`args.level`), set by the frame from the event. A link the script issues keeps `context.level_keep()` (`{ way, factorList }`) and is served where that session was: `context.app_require_kept(kind, value, level, time_ms)` answers `-8 linkMfaRequired` otherwise. On a desk nothing is asked: it has no apps.
- **A call made by an account link** carries the link beside the account (`caller.user.link`; a script reads `context.caller.link`: `{ linkId, permission, app }`, `None` for a session). The frame refuses, for every event that carries a link (one a link made, one a service handed on), an api the script did not open to links and one the link does not give, by the declaration of the script itself; a link asks no hook and no health. A script that opens an api keeps the link inside its app. A call the script makes on (`context.service_call`, an infra service) is said with the link of its own event by the frame, whatever the script holds of its caller.
- **A provider never reads who calls from `params`.** `caller.user` is the account signed in; for `public` there is none. **Whoever runs the backend is the account served at the level `system`** (`caller.user.levelList` holds `system`): what a service keeps for every account (a group of keys a service opens to accounts) is changed by such an account alone, and the provider decides it from `levelList`, never from a role of its own.
- **`resourceList`** of a health says what the instance holds that costs now: `[{ kind, label, state, timeSince, note }]`. A console of any service shows it.
- **Hooks are idempotent**: `onStop` of an instance that runs nothing, `onDestroy` of one already empty, answer done.
- **A provider is a script of the service layer** behind a small frame: a class with `expose` and `@api` methods, handed a context with the instance, the caller and the resources of its platform (`context.owner`, `context.caller.user`, `context.resource`). The frame answers `expose` from the class, runs a hook as the method of the script (`on_create`, `start`, `stop`, `on_destroy`), an api as the method of its name, and `health` as the method `health()` when the script has one (healthy otherwise). It checks nothing the subsystem checked.
- **A refusal of the script is the answer, unchanged**: its code, its message, its `data`. Anything else it raises is `-1` with the type of the failure.
- **A stream api emits with `context.stream_emit(frame)`**; the frame posts what was emitted within a moment in one post. `context.stream_is_listened` says whether somebody still reads; an api that finds nobody may stop. `context.service_call(target, api, params, is_stream_passed=True)` asks a stream api of another service with the frames going where its own go, and returns its answer.
- **`context.secret`** is the secret of the call (`{}` for none). The frame keeps it out of what it logs; a script does the same.
- **`clear`** is the staticmethod `clear_all(resource)` of the script, when it has one: what a forced removal left behind, what no instance led to. A script without it keeps nothing beside its instances.
