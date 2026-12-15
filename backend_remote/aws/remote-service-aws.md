<!-- The design of the backend service subsystem on AWS: which resources hold what, the rows of its table, its doors, how it reaches a provider and who may invoke whom, how a call and a job run, and what the sub-project of a provider looks like. Parent document: @react-doc/backend_remote/README.md. What the subsystem is and answers: @react-doc/backend_remote/service/doc/README.md and remote-service-contract.md. Its code and scripts: @aws_oa/_doc_page_service (doc_page_service_impl.md there says how to deploy and test it). -->

# The Backend Service Subsystem on AWS

The backend of the [backend service subsystem](../service/doc/README.md) on AWS: an HTTP API in front of one function that answers requests, a second function that carries out jobs, and one DynamoDB table. It has no bucket, and it runs no service: **a provider is a function of its own**, deployed by its own sub-project, which the subsystem invokes. Nothing of it runs while nobody asks, and nothing has a fixed fee.

<!--renderComp=DiagramText-->
```text
 a page (a console, a portal)                 anybody (a viewer, a machine)
     │ https, Bearer {access token}                │ https, no token
     ▼                                             ▼
┌───────────────────────────────────────────────────────────┐   the token checked
│ API Gateway http api      GET|POST /{proxy+}  (authorizer)│ ─────────────────►  Cognito
│                           POST /public/{proxy+}  (none)   │   (jwt authorizer)  user pool
└────────┬──────────────────────────────────────────────────┘
         ▼
┌──────────────────┐   the user of the token, its allowances   ┌──────────────────────────┐
│ Lambda  --api    │ ────────────────────────────────────────► │ user table               │
│ a request: 29 s  │                                           │ (_0_auth_cognito)        │
└─┬─────┬────────┬─┘                                           └──────────────────────────┘
  │     │        │ invokes, and waits (25 s)
  │     │        ▼
  │     │   ┌──────────────────────────────┐   its own table, machines, schedules …
  │     │   │ a provider: a Lambda of its  │ ─────────────────────────────────────►
  │     │   │ own sub-project (/livestream)│
  │     │   └──────────────────────────────┘
  │     │ starts a job (does not wait)   ▲                 ▲
  │     ▼                                │ invokes, and    │ a provider asks the subsystem as an
  │   ┌──────────────────┐               │ waits (880 s)   │ instance: the api function invoked
  │   │ Lambda  --worker │ ──────────────┘                 │ with a peer event
  │   │ a job: 900 s     │                                 │
  ▼   └───┬──────────────┘                                 │
┌──────────────────┐                                       │
│ DynamoDB --data  │   templates, instances, routes, jobs  │
└──────────────────┘
```

## The resources

Every name is `{prefix}--{name}` (`@aws_oa/doc/aws_oa.md#sub-project-namespace`), the prefix that of the sub-project (`alice123-2026-doc-page-service`).

| resource | name | what it is for |
| --- | --- | --- |
| DynamoDB table | `--data` | every row of the subsystem: templates, instances, routes, jobs |
| Lambda function, its role | `--api`, `--api-role` | answers a request of the contract; asks a provider for a call or a hook |
| Lambda function, its role | `--worker`, `--worker-role` | carries out one job: asks the provider of an async api, and waits |
| API Gateway HTTP API | `--api` | the address of the subsystem: CORS, the JWT authorizer, the rate limits |
| API Gateway WebSocket API, DynamoDB table | `--stream` | the channel: the connection a page listens on, and the rows of its tickets, channels and connections (ending by themselves) |
| S3 bucket, CloudFront distribution | `--module` | the module site: where the modules of the templates of this deployment are served from |
| groups of the user pool | the roles of its access rules (`doc-page-manage`, for the level `system`) | who changes what other accounts find |
| S3 bucket, CloudFront distribution | `--site` | the built page of the portal Services |

The user pool and the user table are those of `_0_auth_cognito`, shared by every service of the deployment. **No resource of a provider is the subsystem's**: the function of a provider, its role and what it keeps carry the prefix of its own sub-project.

## Who is served

The [access rules](../service/doc/remote-service-contract.md#who-is-served) are those of every service of the remote backend, read the same way: the section `access` of the shared config (`serviceByName.service`), kept a minute, else the rules of the subsystem's own config. What a deployment without a shared config holds:

```yaml
access:
  use:    [{ role: "" }]                                   # any account signed in
  system: [{ role: doc-page-manage, is_mfa_required: true }]
```

- **Any account is served, because the audience of a template decides the rest.** A person who registered at a product holds the role of that product and no role of the consoles; the subsystem must still serve them. What they may do is said per template: its audience (which lists the role), and the allowances of the account.
- **An allowance** is read from the profile row of the account, which the frame of a service reads for every request anyway (`@aws_oa/_0_auth_cognito/auth_cognito_impl.md#allowances`): `service/{templateName}` before `service/*`, each `{ isAllowed?, instanceCountMax? }`. It is written by an account admin, or by `user_allowance.py` of `_0_auth_cognito`.
- **How many instances an account holds** is counted from its rows when it is asked, and kept nowhere.

## The table

One table, `PK pk` + `SK sk`, both texts, no index.

| pk | sk | the row |
| --- | --- | --- |
| `r#template` | `{templateId}` | a template: its name, kind, versions, its declaration as one json text (`exposeText`, with its hash), the initial config, its use, **its provider** (the binding) |
| `r#name` | `{name}` | a name is one template's: written with the template in one transaction |
| `u#{userId}` | `instance#{serviceId}` | an instance of the account: its name, its template `{ templateId, name, versionId }`, its config as one json text, its dependency list, whether it is enabled |
| `u#{userId}` | `route#{infraName}` | the explicit route of an infra name for the account |
| `u#{userId}` | `single#{templateId}` | a template whose script says `single` has an instance of the account: written with the instance on the condition that there is none, so two requests at once make one |
| `p#instance` | `{serviceId}` | which account holds the instance, and of which template: what the route answered to anybody and the listings of the maintenance door read |
| `a#{userId}` | `{actionId}` | an action of the frame: the job of an async api |

- **Templates are in a partition of no account**: whoever runs the backend registers them.
- **A declaration and a config are kept as json text**: a table keeps no fraction as it is, and a declaration holds some.
- **A call of an instance by its id reads two rows** (the instance, its template). A listing reads the partition of the account and the templates.

## The doors

The four doors of every service ([what the subsystems share](../README.md#what-the-subsystems-share)), and one route more:

| door | on AWS | who |
| --- | --- | --- |
| a page | API Gateway, the JWT authorizer | an account signed in |
| answered to anybody | `POST /public/{proxy+}` of the same API, **no authorizer**, a rate limit of its own | an api of a service that says `public` |
| maintenance | the api function invoked with `{ kind: "maintain", … }` | an IAM principal allowed to invoke it: the scripts of a sub-project |
| between subsystems | the api function invoked with `{ kind: "peer", … }` | the role of a provider, let in by a permission on the api function |
| keys | `/k/…`, no authorizer | nobody yet: the subsystem declares no permission of a key |
| links | `GET /l/{proxy+}`, `POST /l/{proxy+}` of the same API, **no authorizer**: the api function reads the link itself (its rows in the user table of `_0_auth_cognito`), its account from the same table, and the groups of that account from the user pool (`cognito-idp:AdminListGroupsForUser` on the role of the api function) | whoever holds an account link, as the account that issued it ([the link door](../service/doc/remote-service-contract.md#the-link-door)) |

**A subsystem that relies on a service** ([the contract](../service/doc/remote-service-contract.md#a-subsystem-that-relies-on-a-service)) comes through the same door between subsystems, as itself: the role of its function is given `lambda:InvokeFunction` on the api function by **its own** ensure script (an identity statement of that role), and the config of the subsystem says which names it may ask for:

```yaml
# config of the backend service subsystem (@aws_oa/_doc_page_service/config.yaml)
peer:
  system_by_name:
    storage:                      # caller: { system: "storage" }
      infra_list: [text-index]    # the infra names it relies on
```

The storage service (`@aws_oa/_doc_page_storage`) is the first: it relies on `text-index` (the index service, `@aws_oa/_doc_page_index`) for the items that turn on the feature `index`.

## A provider

A provider is bound to its template as `{ kind: "lambda", functionName }`. The subsystem invokes that function with one event of the [provider contract](../service/doc/remote-service-contract.md#the-provider-contract) and waits for its answer.

<!--renderComp=DiagramText-->
```text
who may invoke whom                         said by                    made by
  the subsystem (--api-role, --worker-role) a permission on the        the sub-project of the
    -> the function of a provider           PROVIDER's function        provider, when it registers
  a provider (its role)                     a permission on the        the same step
    -> the api function of the subsystem    subsystem's api function
```

- **The subsystem names no provider.** Its two roles have no statement about any function but their own worker. What lets them reach a provider is a statement of the provider's own function policy, for exactly those two roles. So a new provider changes nothing of the subsystem, and the subsystem reaches no function that did not let it in.
- **Registering is three ensures of one script** of the provider's sub-project (`@aws_oa/aws_utils/service_register_util.py`: `template_register`): the two permissions, then `POST /maintain/template/register` at the maintenance door. The subsystem asks the function what it exposes, so the function is deployed first.
- **What goes wrong on the way is an answer of the contract**: a function that is not there, that may not be invoked, or that failed as a whole is `-4 providerUnreachable`; one that did not answer in time is `-6`. The subsystem waits 25 seconds for a call or a hook (below what API Gateway waits), and a job as long as the worker lives.
- **A provider is asked once.** The client of Lambda the subsystem uses does not send a call again that it has sent.

## A call and a job

<!--renderComp=DiagramText-->
```text
POST /api/call (a page)                       POST /public/api/call (anybody)
  the token -> the user, its roles              the pointer p#instance -> the account
  the instance: a row of the account            the instance: enabled
  ready; its template: a row                    the api holds "public"
  the api: declared, answered to a page
  the parameters read against the declaration (service_define.py of react-doc,
  zipped into the functions: the code a desk reads a script with)
    sync    the provider invoked, its answer the answer (the http status follows its code)
    async   an action row written, the worker started; { job } answered at once
              the worker: the provider invoked with the long wait; what it
              answered is the result of the job (GET /job/get)
```

The worker is tried once: a job is taken once, and a second delivery of the same start finds it taken. A job left open longer than a worker lives is ended by the next read.

## The channel

[A call that is listened to](../service/doc/remote-service-contract.md#a-call-that-is-listened-to) needs a connection the backend can write to. The subsystem has one WebSocket API for it, and only what comes back takes that way: a call is made over https, where API Gateway checks the token and a request may be 10 MB.

<!--renderComp=DiagramText-->
```text
POST /channel/open           a ticket row (one minute, one use) and a channel row of the account
wss://…/main?ticket=…        $connect: the ticket is used up, the channel bound to its connection
POST /api/call { listen }    the connection of the channel -> a descriptor { kind: apigw, endpoint, connectionId, callId }
  the worker                 hands the descriptor to the provider with the event
  the provider               posts its frames to the connection itself (PostToConnection), a few at once
  the worker                 posts the end, with the answer, when the provider answered
```

- **Who posts is allowed to by its own role**: `execute-api:ManageConnections` on the WebSocket API of the subsystem (`statement_stream_post`), for the two roles of the subsystem and for the role of every provider that emits. A provider needs nothing else for it: no route, no table.
- **A connection that is gone** answers the post with 410: the sink of the provider closes, `context.stream_is_listened` turns false, and the api may stop.
- **A stream api asked by another service** goes through the worker function, invoked by the calling provider and waited for (the api function ends after 29 seconds; a completion of a model takes longer). The descriptor travels with it, so the callee posts to the page directly.
- **How many functions one listened call holds at once**: the worker and every provider on the way, each waiting for the next. The chain page → conversation → llm → a provider of a model is five functions for as long as the model writes. The concurrency limit of the account is what bounds how many people are answered at once.
- A deployment may turn the channel off (`stream.enabled: false`): `listen` then answers `-3 channelOff`, and a stream api is read as a job.

## The module site

[The module of a template](../service/doc/remote-service-contract.md#the-module-of-a-template) is served from any https address its provider registers. The providers of one deployment share one place, so that no service needs a site of its own: a private bucket behind a CloudFront distribution that answers every origin (`ensure_module_site.py` of the subsystem; `@aws_oa/aws_utils/module_site_util.py`).

```text
s3://{prefix}--module/{templateName}/{version}/…     one build of the module of one template
https://{domain}/{templateName}/{version}/           what is registered as template.module.url
```

- **Every origin, every request header.** The site answers `Access-Control-Allow-Origin: *` by a response headers policy of its own that allows any request header: with a managed one (which allows none) CloudFront leaves the header out for a request of Chromium over HTTP/2, which carries `priority`, and the page is refused the module.
- **A build is named by what it holds** (a hash of its files), so the files below a version never change and are cached for a year. A new build is a new folder and a new address; the builds before the last three are removed when a new one is placed.
- **The provider places its build when it registers** (`module_build`, `module_place`, then `template_register` with `module`): one script run updates the function and the module together.

## The sub-project of a provider

A service is deployed by a sub-project of its own (`@aws_oa/livestream` is the first). What it holds:

```text
backend/
  lambda_function.py     lambda_handler = provider_build(TheService, resource_make)
  {name}_service.py      the script: class TheService(Service) with expose and @api methods,
                         as a desk loads one from the folder of a template
module/                  optional: the federated module of the service (vite), with what a page loads from it
ensure_architect.py      its own resources (a table, a role, the function …), with its own prefix
service_register.py      template_register(…): the permissions, then the template at the subsystem;
                         --pause, --resume, --terminate; the module built and placed first, where it has one
```

- **The frame of a provider** is `@aws_oa/aws_utils/service_provider_util.py`, zipped into the function beside the script with `service_define.py` of react-doc: it turns an event into a call of the script and the script's answer into `{ code, message, data }`.
- **A script object is made per event and keeps nothing between events.** What an instance holds is kept in what the function was handed (`context.resource`: a table of the provider), under `(context.owner.userId, context.service_id)`.
- **An event that is not the subsystem's** (a schedule of the provider itself) is the provider's own: `provider_build(..., event_other=…)`, and `ServiceProvider.service_make(instance)` gives it the script object of an instance.
- **A script that calls another service** (`self.context.infra(name)`, `self.context.service_call(target, api)`) reaches the subsystem at the door between subsystems: its function is given the name of the subsystem's api function (`FUNCTION_SUBSYSTEM`) and, for a call that hands a stream on, of its worker function (`FUNCTION_SUBSYSTEM_LONG`), and its role is let in at both when it registers.
- **What an app asks of the data a provider keeps** ([the contract](../service/doc/remote-service-contract.md#what-an-app-asks)) is decided with what the subsystem hands every event: the level of the session behind it (`caller.level`) and the apps of the shared config as the subsystem read them (`appByName`). A provider reads no shared config: its function has no environment and no permission for the table of the shared config. The frame reads `access_rule_util.py` and `user_identity_util.py` (zipped with it: `PROVIDER_FRAME_PATH_LIST`) when a script first asks, and hands the level on at the door between subsystems (`args.level`).
- **A middle service** stands between the services that use something and the ones that provide it, with a contract on each side: `@aws_oa/_doc_page_llm` gives every service chat completions of language models (the infra name `llm`) and asks the providers registered behind it (`@aws_oa/_doc_page_llm_claude`). A provider of that kind is no template of the subsystem: it is known to its middle service alone.

## What AWS answers itself

- **401** of the JWT authorizer for a token that is none; **429** past a rate limit; a **5xx** of API Gateway. A client turns them into the response format by their http status.
- The functions answer in the response format whatever happens: the handler of the door catches everything.

## The site of the portal

The portal Services (the package `remote-service`) is a doc page made for the deployment and hosted like the portal of every service: one html file in a private bucket behind a CloudFront distribution (`ensure_frontend.py`; `@aws_oa/aws_utils/site_util.py`).

## Where the code is

```text
@aws_oa/_doc_page_service/
  backend/service_subsystem.py  the subsystem: every route of the contract (no boto3)
  backend/service_gate.py       how a provider is asked: the kinds of bindings
  backend/lambda_function.py    the subsystem in lambda
  service_store_local.py        the subsystem on a table in memory, for tests and for the tests of providers
  service_sample.py             sample services, written as a provider writes one
  ensure_architect.py, ensure_module_site.py, check_deploy.py, local_serve.py, test.py
@aws_oa/aws_utils/
  stream_channel_util.py        the channel: tickets, connections, the sink a provider emits into
  module_site_util.py           the module site, and how a provider builds and places its module
  service_provider_util.py      the frame of a provider
  service_register_util.py      how a provider registers its template
  remote_service_util.py        the frame of every service of the remote backend
```
