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
| `-3` | 404 | not found: the route, the template, the instance, the api, the job |
| `-4` | 409 | not ready. `data.reason`: `disabled`, `error` (the instance), `templateGone` (its template is no longer registered), `providerUnreachable`, `infraUnavailable` (an infra name the call depends on has no ready instance) |
| `-6` | 504 | the provider did not answer in time |
| `-7` | 401 | nobody is signed in, or the session is not accepted |
| `-8` | 403 | refused. `data.reason`: `roleRequired`, `mfaSetupRequired`, `accountDisabled` (the access rules), `audience` (the account may not use the template), `callerNotAllowed` (the api is not answered to this caller), `dependencyNotDeclared`, `maintainDoorOnly` |
| `-10` | 413 | a limit. `data.limit`: `instanceCountMax` (of this template, for this account), `single`, `accountInstanceCountMax` (of every template together), `actionOpenCountMax`, `paramSizeMax`, `configSizeMax`; at the maintenance door `templateCountMax`, `exposeSizeMax`, `templateMemberCountMax` |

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
- Three sorts of routes: answered to anybody (`/status`, `/public/api/call`), to an account the subsystem serves (everything else), and at the maintenance door only (`/maintain/…`).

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
             timeCreated, timeRegistered }
instance = { serviceId, name, description, kind,
             isEnabled, status: ready | disabled | error, message,
             template: { templateId, name, versionId },      what it was made of: a record
             templateState: current | newer | gone,          how that template stands now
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
             user: { userId, userName, roleList } | null,     null for public
             serviceId,                    the calling instance, for kind service
             clientInstanceId, chain: [serviceId] }
```

**`expose`** is what a service script exposes, normalized as on a desk ([what a service script exposes](../../../main/doc_page_impl_service_backend.md#what-a-service-script-exposes)): `meta`, `apiList`, `configDefineList`, `dependencyList`, `infra`, `instance`, `lifecycle`, `hookList`, and what the script adds of its own. Two things of it matter only here:

- **`instance`**: `{ mode: single | multiple, label? }`. `multiple` when absent. `label`: what the service calls one instance (`Channel`): what a new one is named after.
- **`callerKindList`** of an api may hold **`public`**: answered to anybody, at `/public/api/call`. An api that does not hold `page` is never answered to a page.
- **The caller kinds are those of the service layer**, so a script declares them once for a desk and a cloud. `kernel` is how a script names the runtime that hosts it: here, the subsystem itself (a hook, a health it asks).

**An infra name is `available`** when it is routed to an instance that is ready, **`unavailable`** when the instance it is routed to is disabled or in error (there is a provider: no second, empty one is made to hide it), **`notProvided`** when no instance of the account provides it.

**A job is `done` when the provider answered**, whatever it answered: its `result` is the api's own answer, a refusal included. A job that never reached an answer (its instance was removed meanwhile, its worker is gone) is `done` too, with a `result` that says so (`-1`, `-6`). `progress` is 0, then 1.

What a desk has and the subsystem has not: `dashboardList`, `dashboardRemote`, `compList` (the pages of a remote service are components of a package), `execution.mode: resident` (nothing runs between calls).

## Routes of an account

```text
GET  /status                     { service, contractVersion, auth, access, limit, clientInstanceHeader, key,
                                   subsystem: { templateCount, providerKindList } }                    (anybody)
GET  /registry                   { account, templateList, instanceList, infraList, status }
GET  /overview                   the same, with { actionList, actionOpenCount, actionCount }: what a console reads
GET  /account                    { account: { userId, userName, instanceCount, instanceCountByTemplate } }

GET  /template/list              { templateList }                          those the account may use, or holds an instance of
GET  /template/get      ?templateId= | templateName=                     { template }
GET  /template/openrpc  ?templateId= | templateName=                     the apis as an OpenRPC document
POST /template/use/set  { templateId, use: { audience?, nameList?, roleList?, instanceCountMax? } }   { template }   (level system)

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

POST /api/call          { target, api, params }      a sync api: its own answer; an async api: { job }
GET  /job/get           ?serviceId= &jobId=          { job }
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
the provider asked: onCreate, then onStart                        its refusal is the answer; nothing is kept
the instance row written, with the template { templateId, name, versionId }
```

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

**`/api/call`**: [a call](README.md#a-call). The parameters are checked against the declaration before the provider is asked. A sync api is answered when the provider answered, or `-6`. An async api answers `{ job }` at once.

## Routes answered to anybody

```text
POST /public/api/call   { serviceId, api, params }      the api's own answer
```

- The instance is named by its id (`-3` for none), and must be enabled (`-4`). The api must hold `public` in its `callerKindList` (`-8 callerNotAllowed` otherwise, and for an api that does not exist: nothing tells the two apart).
- The caller is `{ kind: public, user: null }`. **The api decides whom it answers**, from what it is handed (a link and its passcode, a token of a machine).
- Only sync apis. The rate of this route is limited apart from the others.

## The maintenance door

The routes of an account, asked as an account by whoever runs the backend, and these:

```text
POST /maintain/template/register   { template: { name, kind?, description?, config?, provision?, note? },
                                     provider: binding, use? }             { template, isNew, isVersionNew }
POST /maintain/template/use/set    { templateId | templateName, use }      { template }
POST /maintain/template/remove     { templateId | templateName }           { templateId, instanceCount }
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
```

- **A binding** says where a provider is asked, and its kind is the platform's: `{ kind: "lambda", functionName }` on AWS, `{ kind: "local", name }` for a subsystem run on a desk. A page never reads it.
- **Removing a template** keeps its instances listed; their calls answer `-4 templateGone`.

## The door between subsystems

A provider asks the subsystem as an instance: an infra service by its name, another instance of the account.

```text
{ kind: peer, userId, method: POST, path: /api/call,
  args: { target, api, params, caller: { serviceId, chain } } }
```

- `caller.serviceId` must be an instance of that account (`-8 callerNotAllowed`). Its dependency list must hold the infra name of an infra target (`-8 dependencyNotDeclared`). `caller.user` is the account the chain began with, handed on as the provider was handed it.
- An instance already in `chain` is refused (`-1`): the call would come back to itself.
- The callee reads the caller as `{ kind: service, serviceId, user }`, with the account the chain began with.
- **A provider reads and calls there, and nothing else**: the routes that read (`/instance/resolve`, `/instance/get`, `/job/get`, `/registry`) and `/api/call`. It makes, changes and removes no instance (`-8 callerNotAllowed`): a person does.

## The provider contract

What a provider answers. The subsystem sends one event, the provider answers `{ code, message, data }`. How an event is sent is the binding's.

```text
{ kind: "service", op: "expose" }
     -> { expose, config }                 its declaration, and the initial config of an instance

{ kind: "service", op: "hook", hook: onCreate | onStart | onStop | onDestroy,
  instance, caller, timeZone }
     -> {}                                  a refusal ends what the subsystem was doing

{ kind: "service", op: "api", api, params, instance, caller, timeZone, jobId? }
     -> the api's own answer

{ kind: "service", op: "health", instance, caller, timeZone }
     -> { health: healthy | degraded | unhealthy, message, resourceList? }

instance = { serviceId, name, kind, config, isEnabled,
             template: { templateId, name, versionId },
             owner: { userId, userName }, dependencyList,
             timeCreated }                  unix milliseconds: a provider writes a time in the zone of its reader
```

`timeZone` is the zone of whoever reads the answer (`"+09"`), so a provider answers its times as texts with that zone. A hook the script does not implement (`expose.hookList`) is not sent.

| hook | when | what a provider does |
| --- | --- | --- |
| `onCreate` | once, before the instance is kept | makes what the instance has from its start |
| `onStart` | after `onCreate`, and when the instance is enabled | nothing, for most |
| `onStop` | when it is disabled, and before `onDestroy` | stops what the instance runs: nothing that costs is left running |
| `onDestroy` | once, when it is removed | removes what it kept for the instance |

- **A provider keeps everything per `(owner.userId, serviceId)`**, and trusts both: the subsystem set them.
- **A provider never reads who calls from `params`.** `caller.user` is the account signed in; for `public` there is none.
- **`resourceList`** of a health says what the instance holds that costs now: `[{ kind, label, state, timeSince, note }]`. A console of any service shows it.
- **Hooks are idempotent**: `onStop` of an instance that runs nothing, `onDestroy` of one already empty, answer done.
- **A provider is a script of the service layer** behind a small frame: a class with `expose` and `@api` methods, handed a context with the instance, the caller and the resources of its platform (`context.owner`, `context.caller.user`, `context.resource`). The frame answers `expose` from the class, runs a hook as the method of the script (`on_create`, `start`, `stop`, `on_destroy`), an api as the method of its name, and `health` as the method `health()` when the script has one (healthy otherwise). It checks nothing the subsystem checked.
- **A refusal of the script is the answer, unchanged**: its code, its message, its `data`. Anything else it raises is `-1` with the type of the failure.
