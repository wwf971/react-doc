<!-- Design of the service layer, the page side: reaching a backend (the local one, the ones a doc page declares), the Vite plugin, DocServiceStore, the service backends of a page and what a doc page relies on, dashboards in the registry, the dashboard frame and module, the Services tab, the example. Parent document: doc_page_impl_service.md. -->

# Services: Dashboards and the Services Tab

How the page reaches a backend ([Services: The Backend](doc_page_impl_service_backend.md)) and shows its instances: through `DocServiceStore`, the dashboards a document places, and the Services tab of the settings panel.

## Reaching the backend

What a backend offers the page is of two sorts: **dashboards**, components of the registry whose module each instance serves, and **apis**, which an instance answers. A page asks services at **backends**, of two sorts:

| | the local backend | a backend a doc page declares |
| --- | --- | --- |
| what it is | the Python program of [Services: The Backend](doc_page_impl_service_backend.md): it reads the service folders of the doc pages and runs their instances | whatever answers the client of its **type**, which a package brings: a backend service subsystem in a cloud, say ([Service backends of a page](#service-backends-of-a-page)) |
| how many | one, or none | any number, each with an id |
| where it is said | `config.service.endpoint` of `DocPageMdx`, which the host passes | `.doc-page/service.yaml` of a doc page: `backendList` |
| reached | on the page's own origin, through the development server | by the page itself, over the network, as the person signed in |
| in a build | absent | present: a built page reaches it as a development server's page does |
| it offers | templates, instances, dashboards, the logs, the object registry | templates and instances with their apis, for the account signed in |

Both are reached by one path. A dashboard, a component or a panel of the page never knows an address, nor whether the page is served by the development server or is a built site, nor where a backend runs:

```text
a dashboard / a component      onEvent('serviceApiCallRequest' | 'serviceJobGetRequest' | 'serviceResolveRequest', …)
the Services tab               the store's methods
        ▼  the service route of the event layer
DocServiceStore                the registry of every backend, the dashboard modules, every call: the only
        │                      owner of the clients. a call goes to the backend its target names, holds or
        │                      a requirement resolved to; else to the local one
        ├─► lib/doc-service-api.js     the client of the local backend: {endpoint}/registry, /api/call, /job/get,
        │        ▲  endpoint           /instance/dashboard/{serviceId}/{entry}, the icons
        │        DocEnvStore.endpointGet('service')   ← config.service.endpoint of DocPageMdx, which the host passes
        └─► the driver of a type       the client of a declared backend, made by the package that brings its type
                 ▲  backend            (clientCreate), with the credential of the auth layer
                 configDoc.serviceDeclared.backendList   ← .doc-page/service.yaml of the loaded doc pages
```

**The local backend.** A dashboard's module comes the way its calls go: the store asks the client for the url of an instance's remote entry and imports it ([Dashboard module](#dashboard-module)), so a dashboard placed in a document is found under the same address as the calls it makes. Nothing else of the page builds a url of the backend, and nothing reads `docServiceEndpoint` but the host that passes it. The address is a url prefix, and where the page runs only changes which prefix the host passes:

| the page | the local backend | the address | who answers it |
| --- | --- | --- | --- |
| the development server | on this machine, launched by it or by hand | `{base}/__doc-service` (the virtual module's `docServiceEndpoint`) | the development server forwards it ([The Vite plugin](#the-vite-plugin)) |
| a built site | none | `''` | nobody: `backendStatus: 'none'`, every dashboard says so |

The environment offers `service` whatever the kind of the page ([The environment](doc_page_impl.md#the-environment)): the service backend is not the server of the page but a process of its own. Whether it answers is the store's `backendStatus`.

**A built page and a cloud.** The Python backend is a program of a desk: it sends no CORS headers on purpose, its registry is the folders of one machine, and nobody signs in to it. A page placed in a cloud asks services at a backend it **declares** instead, of a type made for that: one that is reached cross-origin, serves each account its own instances, and decides at every request who is served. The Python backend deployed on a server is what remains open ([TODO](doc_page_impl_TODO.md#service-deployed-backend)).

## The Vite plugin

The page reaches the backend through the development server, never directly. `plugin/doc-service-server.ts` reads the `service` section of `config.yaml` and adds one middleware that forwards `{base}/__doc-service/*` to the backend unchanged (method, body, status, headers); when the backend cannot be reached it answers `{ code: -5, message }` with http 503, the one code the page reads as "backend down". One route is the plugin's own: `POST {base}/__doc-service/registry/docpage/sync`, whose body it builds from the doc pages it loaded (every root and included doc page, its folder and its service file) before forwarding ([Where templates and instances come from](doc_page_impl_service.md#where-templates-and-instances-come-from)).

```yaml
# config.yaml
service:
  backendConfigFile: ../example_doc/.doc-page/service-backend.yaml # the backend's config: its address and folders
  launch: true                    # optional: the development server starts the backend
  # python: python3               # optional: the interpreter of the launch
  # backend: http://host:port     # optional: another address over the file's (alone: a backend without a known config)
```

**The address is written once**, as `host` and `port` of the backend config ([Backend config](doc_page_impl_service_backend.md#backend-config)): the backend listens there and the plugin forwards there (`http://{host}:{port}`, the loopback for `0.0.0.0`; the backend's defaults `127.0.0.1:45190` when the file has none). `service.backend` overrides it for a backend that does not run with that file; a section needs one of the two. With `launch` (which needs `backendConfigFile`), the development server runs `{python} main/service-backend/server.py --config {backendConfigFile}` as it starts, unless something answers at the address already (a backend started by hand is used as it is). Its output goes to the server's terminal; Ctrl+C reaches it with the server, and the server's exit stops it otherwise; a restart of the server (a change of the vite config) keeps it. A launch that fails (no interpreter, the port taken) is a warning, and the page says "backend down".

The service folders of every loaded doc page (the convention ones, or those of its `.doc-page/service.yaml`) are not documents: the source scan skips them like `.doc-page/`, the asset folders and the component folders, and a change in them (a sqlite journal, a dashboard build) never reloads the page or regenerates the manifest ([Doc page source service layer](doc_page_impl_source.md)). The same file says the backends a doc page declares and what it relies on, which the plugin hands to the page in development and in a build alike ([Service backends of a page](#service-backends-of-a-page)). `backendConfigFile` is read for the same reason, for the plain folders the backend config lists outside doc pages. The virtual module exports `docServiceEndpoint`, the url of the forwarded api during `vite`, and the empty string in a build or without a `service` section; the host passes it as `config.service.endpoint` of `DocPageMdx` ([Consumer setup](doc_page_impl_detail.md#consumer-setup)), the one address the page reaches the backend by ([Reaching the backend](#reaching-the-backend)). Without an endpoint `DocServiceStore` has no backend (`backendStatus: 'none'`), and every dashboard says so.

## DocServiceStore

`DocServiceStore` (`store/DocServiceStore.ts`) knows what the backend's registry last said, creates instances from templates, works the instances from the Services tab (their dependencies, enabling, deletion, the route of an infra name, the logs), loads the dashboard modules of the instances, tells a dashboard what keeps it from showing, and answers the dashboards' events.

- `backendStatus`: `none` (no endpoint: no `service` section, or a build given no address), `loading` (the first answer is awaited), `up`, `down` (the development server answered -5); `backendMessage` says why, `backendInfo` is the backend's `/status`, `kernel` its `status.kernel` (the doc pages mounted with their service folders, the reconcile tick and count, `problemList`, the state of the kernel log: `bufferCount`, `flushedCount`, `droppedCount`, `flushError`, `loggingServiceId`, `loggingStatus`).
- `templateList`, `instanceList`, `infraList`: the last registry, read in **one call** (`GET /registry`) by `refresh()`: the templates (listed, never run; each with `kind`, `origin`, `provision`, `infraName`), the instances (each with `kind`, `origin`, `provision`, `dependencyList`, `dependencyStatusList`, `health`, `executionMode`, `hookRecordList`, …) and the routing table of the kernel, one entry per infra name required, provided or templated (`{ name, serviceId, status: available | unavailable | notProvided, isRouteExplicit, providerList, consumerList, templateList, storage }`). `templateGet`, `templateGetByName`, `instanceGet`, `infraGet(name)`, `templateListOfKind(kind)`, `instanceListOfKind(kind)` (`app` | `infra`), `instanceListOfTemplate(templateId)` (the instances created from a template, by the id they recorded), `instanceListOfTemplateName(name)` (the instances a dashboard of that template name may show, by the name they recorded). `refresh()` runs at start, then again every 15 s while the backend is up (so a backend stopped, or an instance stopping or turning `waiting`, is seen without a call failing first) and every 5 s while it is down (so the dashboards come back by themselves when it is started). A call answered -5 marks the backend down at once; a call answered -3, -4 or -7, or any answer while it was down, asks for the registry again.
- **The doc pages synced into the kernel**: whenever the backend turns `up` (the first answer, or up again after `down`) the store posts `registry/docpage/sync` with an empty body (`docPageSync()`); the development server fills it with the doc pages the page loaded, so the kernel reads their service folders too (temporary mounts included). Any failure is kept quiet and the sync is tried again at the next turn-up. When the store is given the source store (`options.sourceStore`, the part it reads: `docPageAliasMain`, `docPageList`), a change of the workspace's doc page list syncs again at once (a mobx reaction); a sync whose answer lists other doc pages than the kernel knew makes the registry be asked again, for the templates they hold.
- The writes of the Services tab, each with its pending state (`{ status: idle | submitting | error, message }`) in `settings` and the registry asked again after success: `instanceCreate({ templateId, name, description?, config?, docPageAlias? })` (`settings.create`; the instance goes to the instance folder of its kind of the doc page named, else of the template's own doc page, else the backend's default; for a **built-in** template, shipped by the package and of no doc page, the store passes the page's main doc page `docPageAliasMain` unless told otherwise, so the instance is created in the current doc page's folder; the new instance's card is chosen), `templateVersionNew(templateId, note)` (`settings.versionNew`), `instanceDependencySet(serviceId, dependencyList, isDependencyDynamicAllowed?)` (`settings.dependencySet`; `dependencyList` items are a name or `{ name, isRequired?, onUnavailable?: report | reject }`; the backend restarts the instance), `instanceEnableSet(serviceId, isEnabled)` (`settings.enableSet`), `instanceDelete(serviceId)` (`settings.delete`; the backend stops the instance, runs its `onDestroy` hook and renames its folder `.deleted-{dirName}-{time}`, keeping its data; the chosen card is cleared when it was this one), `infraRouteSet(name, serviceId | '')` (`settings.routeSet`; `''` goes back to the default route, the oldest ready provider).
- **Logs**: `logQuery(query)` and `logFacetGet()` call the `logging` infra service with the target `{ infra: 'logging' }` (`api/call`, apis `logQuery` / `logFacetGet`); when that answers **-7** (no instance provides `logging`, or it is not ready) they fall back to the kernel's own buffer (`GET /log/recent`), filtered and faceted in the store. `query` is `{ principalKind?, principalId?, feature?, level? (the lowest), text?, timeFrom?, timeTo?, limit = 50, offset? }`. The last result is `settings.log`: `{ status: idle | loading | done | error, source: logging | kernel, recordList (newest first), total, facet: { principalList, featureList, levelList }, query, message }`; only the answer of the last query sent is kept. `serviceLogLevelList` is `debug, info, warn, error`.
- `moduleByServiceId`: the dashboard module of each instance, `{ status: loading | done | error, module, message, entryUrl }`, loaded once per build ([Dashboard module](#dashboard-module)); an infra instance without dashboards (`dashboardRemote` null) has none.
- `settings`: the Services tab: the template chosen and the instance chosen (one per area; choosing an instance clears the pending states of the instance writes), the pending states above, the last log query, the state of the config dashboards shown there (in memory: the tab is no document).
- `objectTypeList`, `objectProviderList`: the types and the object providers of the backend's object registry, read with the registry; `objectCall`, `backendUrlGet`, `moduleExportGet` are what the backend peer provider of the page's object registry (`lib/doc-object-provider-backend.js`) reaches the backend and the modules through; the registry itself reads nothing of this store ([The page and the backend](doc_page_impl_obj.md#the-page-and-the-backend)).
- `dashboardInsertList`: every dashboard of every template that can be used, then those of instances whose template name no template has any more, for the insert menu ([Creating a dashboard](#creating-a-dashboard)).
- `ServiceTarget`, what a call names, is `{ serviceId }`, `{ templateId, versionId? }`, **`{ infra: name }`** (the current instance providing an infra name) or `{ templateName }` (an instance made of the template of that name); a dashboard may use any of them as `data.target` of `serviceApiCallRequest` / `serviceResolveRequest` unchanged ([Calls between services](doc_page_impl_service_kernel.md#calls-between-services)). A target may name its backend (`backendId`); without it the store finds the backend ([a call finds its backend](#a-call-finds-its-backend)).
- **The backends a doc page declares** (`backendList`, `requireList`, `backendRefresh`, the writes with a `backendId`) are a part of the same store, beside what it keeps of the local backend: [Service backends of a page](#service-backends-of-a-page).

A dashboard names what it shows by `{ templateName, dashboardId, serviceId }`: the template and the dashboard by its component id, the instance by its data. `dashboardProblemGet(ref)` says why it cannot show, `null` when it can, checking in the order a reader can fix it:

| kind | when |
| --- | --- |
| `backendNone` | the page has no backend (no `service` section, or a build given no address) |
| `loading` | the first answer of the backend is awaited, or the module is loading |
| `backendDown` | the backend cannot be reached |
| `templateNotFound` | bound to no instance, and no template has this name nor any instance recorded it: nothing to choose |
| `serviceNotBound` | the dashboard is bound to no instance yet: choose one |
| `serviceNotFound` | no instance folder has this id |
| `templateMismatch` | the instance was created from a template of another name |
| `serviceNotReady` | the instance is `starting`, `waiting` (a required infra service is not available yet; the kernel starts it when it is), `disabled`, or in `error` (its message: its config, its script, its `start()`, the dependency it waits for) |
| `dashboardNotFound` | the instance's script has no dashboard of this id (the ids it has are listed) |
| `moduleNotBuilt` | the instance's dashboard module is not built (what to build is named) |
| `moduleError` | the module failed to load, has no such export, or the dashboard threw while rendering |

Everything after the instance is read from the instance, not from its template: a dashboard shows what the instance's own copy declares and serves. The answer codes a dashboard's call may get are listed in `lib/doc-service-api.js` (0, -1 … -6, and **-7**: an infra service the call depends on is unavailable: nobody provides the name, its instance is not ready, or a required dependency of the called instance is unavailable and its `onUnavailable` is `reject`); the frame's status badge knows `waiting` beside `ready`, `starting`, `disabled`, `error`.

## Service backends of a page

The page has one backend of its own, the local one. Any other is **declared by a doc page**, and is of a **type a package brings**, the way a storage point is of a storage type and an auth provider of an auth kind: the service layer of the page knows no platform and no contract but the client a type hands it.

```text
a package                          a doc page                              the page
service-backend-type.yaml          .doc-page/service.yaml                  DocServiceStore
  a type, and the module             backendList   a backend of a type,      backendList   each with its state:
  of its driver                                    where it is, who                        up, signed out, refused, …
        │                                          signs in                  requireList   each met, or why not
        │                            requireList   a service template        a call        to the backend that holds
        ▼                                          it relies on                            its target
  the driver makes a client of each backend, asked with the credential of the auth layer
```

### A type, brought by a package

A package declares its service backend types in `service-backend-type.yaml` at its top, an optional file like `auth-kind.yaml` ([what a package brings](doc_page_impl_package.md#what-a-package-brings)):

```yaml
# {package}/service-backend-type.yaml
serviceBackendTypeList:
  - id: remote-service.subsystem          # {package name}.{word}: unique in the page
    label: Backend service subsystem
    description: …
    module: { entry: ./comp-mdx/backend/service-backend-subsystem.js, export: serviceBackendSubsystem }   # relative to the file
```

The module's export is the **driver** of the type. The plugin imports it into the page with the config (`docServiceBackendTypeList` of the virtual module: `[{ id, label, description, driver }]`, a static import bundled into a build like a component's module), and the host passes it as `data.serviceBackendTypeList`:

```js
export const serviceBackendSubsystem = {
  // '' when the config of a backend reads, else why not
  configProblemGet(config),
  // the client of one backend. credentialGet(): the credential of the session of the auth provider the
  // backend names, { code, message, data: { token } }; undefined when it names none.
  // clientInstanceIdGet(): the id this page names itself with
  clientCreate({ backend, credentialGet, clientInstanceIdGet }) {
    return {
      statusGet(),                         // what the backend says of itself, asked without a session
      registryGet(),                       // { account, templateList, instanceList, infraList, status }
      instanceCreate({ templateId?, templateName?, name?, description?, config? }),
      instanceUpdate({ serviceId, name?, description?, config? }),
      instanceEnableSet(serviceId, isEnabled), instanceDelete(serviceId),
      instanceResolve(target), apiCall(target, api, params), jobGet(serviceId, jobId),
    };                                     // every call answers { code, message, data }
  },
};
```

A driver that throws, or answers no result, is a backend that failed (`-1`), never a broken page.

### A backend, and what a doc page relies on

A doc page says both in its service config file, the file that may name its service folders ([Service folders](doc_page_impl_dir.md#service-folders)):

```yaml
# .doc-page/service.yaml
backendList:
  - id: cloud                  # lower-case letters, digits, "-"; "local" is the backend of the development server
    type: remote-service.subsystem
    label: Cloud
    config: { url: https://… } # what the type reads
    auth: { provider: frontend:w6… }   # optional: the auth provider whose session it is asked with
requireList:
  - template: livestream       # the name of a service template (a bare name is enough)
    backend: cloud             # optional: any backend of the page when absent, the local one first
    isRequired: true           # optional, true when absent
    note: the channels of the portal Livestream
```

- **A doc page names a backend once, and a service by the name of its template.** Where the service runs is the backend's to know: a second service the page relies on is one more line of `requireList`.
- **Every loaded doc page is read** (root ones, included ones, temporary mounts), in development and in a build. The page gets `configDoc.serviceDeclared: { typeList, backendList, requireList, problemList }`; the first declaration of a backend id is kept, a later one is a problem.
- **A file that does not read is a problem, never a crash**: an entry that does not read is left out with a message (`problemList`: its file and what is wrong), which the Services tab lists; the rest of the file holds.
- **A file that names no folder list keeps the convention folders**, so a doc page writes the file for its backends alone.
- **A package treated as a doc page says both too**, in its `.doc-page/service.yaml`, though it has no service folders of its own ([a package as a doc page](doc_page_impl_package.md#a-package-as-a-doc-page)): served alone, it is worked against a backend of a desk and shows what it relies on. A folder list in that file is a problem, said and passed over; a package only imported by a doc page is no doc page, and nothing of its `.doc-page/` is read.
- **The Python backend passes over both keys**: they are the page's.

### What the store keeps of them

```text
backendSetup({ authStore, typeList })      what the page hands the store once its auth layer is there
backendList     [{ id, type, label, config, auth, docPageAlias, state }]
backendGet(id), backendTypeGet(typeId), backendProviderRefGet(backend)
  state         { status, code, reason, message, info, account, templateList, instanceList, infraList }
    status      loading        being asked, or its session is being read
                up             it answered its registry for the account signed in
                down           not reached, or it failed (code, message)
                signedOut      it asks an account, and nobody is signed in to its auth provider
                refused        it does not serve the account (reason: roleRequired, mfaSetupRequired, …)
                typeMissing    no package of the page brings its type
                configInvalid  its config, or its auth provider, does not read (message)
    info        what it says of itself (statusGet), known before anyone signs in
requireList     [{ template, backend, isRequired, note, docPageAlias, state }]
requireGet(templateName)                   the first requirement of that name
  state         { status, message, backendId, templateId, instanceList }
    status      met              the account holds an instance of the template at a backend
                noInstance       the template is there and may be used: make the first instance
                notAllowed       the template is there, and the account may not use it
                templateMissing  the backend is up and shows this account no such template
                backendMissing   the page has no backend of the id named
                signedOut, refused, loading, down     the backend cannot say: its own state
backendRefresh(id?), refreshAll(), isBackendRefreshing, isBackendDeclared, serviceDeclared
instanceCreate({ backendId, templateId | templateName, name?, description?, config? })
instanceUpdate({ backendId?, serviceId, name?, description?, config? })
instanceEnableSet(serviceId, isEnabled, backendId?), instanceDelete(serviceId, backendId?)
backendRouteGet(target)                    the backend a call of a target goes to: { backendId, message }
```

- **A backend is asked rarely, never on a timer**: when the page starts, when its declaration or the session of its auth provider changes (signed in, signed out, another account, other roles), after a write, after a call it failed (a session that ended, an instance gone), and when asked (`backendRefresh`, the refresh of the Services tab). Asked while it is being asked, it is asked once more when that ends.
- **Who is served is the backend's to say.** The store asks its status first (without a session), then its registry with the credential of the auth layer (`authStore.credentialGet(provider, { consumer: { kind: 'serviceBackend', id, label } })`). A refusal for want of a role is asked once more with a credential made anew, which says the roles of the account as they are now. A backend whose status says it signs nobody in (`auth.kind: none`) is asked without a session.
- **A requirement is resolved from what the backends said**, with no request of its own (`serviceRequireStateBuild`). One that names no backend is looked for at the local backend first, then at the declared ones in their order: the first that holds an instance meets it, and a backend that has the template says more than one that lacks it.
- **A write goes to the backend named** (`backendId`), or to the one that holds the instance; without either to the local backend, as before there were others. An instance of a declared backend is made **at once**: a name of the backend's own when none is given, the config of its template.

- **A tab that uses the account through a link is answered no registry** ([a session of a link](doc_page_impl_auth.md#a-session-of-a-link)): a backend lists that route for no link. For every template the doc pages rely on there, the store asks for the instance a call of it goes to (`instanceResolve`), then for the template of that instance by its id (`templateGet`: its module, what it exposes), so a requirement is met, a call finds its instance and a library of the module is loaded as for a person signed in; a target the doc pages name no requirement for is asked the same way when its module is first asked for. What the account holds beside is not listed. An account that never used a service says so (`noInstance`: *this account has not used this service yet*), and nothing is made for it: `instanceOfTemplateEnsure` answers `-3` with those words, and the writes of an instance are refused in the page. A link that only reads is given no channel, so its listened calls are made without listening. A backend that opens no door for links is said as a refusal of that backend alone (`refused`, `linkDoorOff`: *This service takes no links*), and the link goes on.
- **`providerRefOfTargetGet(target)`** answers the auth provider a call of a target is asked as (the one its backend names): what a component asks the auth layer about, as who is signed in or what a link gives.

<a id="a-call-finds-its-backend"></a>**A call finds its backend** (`apiCall`, `instanceResolve`, `jobGet`):

| the target | goes to |
| --- | --- |
| names a backend (`backendId`: `local`, or a declared id) | that backend |
| `{ serviceId }` | the declared backend whose instance list holds it; else the local one (a page without one: its one declared backend) |
| `{ templateName }` | the backend a requirement of that name resolved to, then the one it names; else a backend that has the template |
| `{ templateId }` of a declared backend's template list | that backend |
| `{ infra }`, anything else | the local backend, as before |

### What a component is handed

A component of a package works a service its doc page relies on without knowing a backend:

```js
// the state: observable, read while drawing
const { serviceStore } = useDocStores();
const require = serviceStore.requireGet('livestream');     // { state: { status, message, backendId, instanceList } }
const backend = serviceStore.backendGet(require?.state.backendId);   // its label, its config, its state

// a call, through the event layer (any component, a dashboard or not) or the store
const result = await onEvent('serviceApiCallRequest', { target: { serviceId }, api: 'channelGet', params: {} });
await serviceStore.apiCall({ templateName: 'livestream' }, 'channelGet', {});
await serviceStore.instanceCreate({ backendId: require.state.backendId, templateName: 'livestream' });
```

- **Any component may call**: `serviceApiCallRequest` and `serviceResolveRequest` are answered to whoever names a target (`data.target`), `serviceJobGetRequest` to whoever names the instance of the job (`data.serviceId`). A dashboard still calls its own instance without one ([Dashboard events](#dashboard-events)); the bind and the state of a dashboard stay a dashboard's.
- **A component says the one thing to do** from the state of its requirement: sign in (`authStore.signInOpen(serviceStore.backendProviderRefGet(backend))`), ask for the role, make the first instance.

**A call that is listened to, a secret, a library.** What a service of a declared backend may offer beyond a call and its answer ([the contract](../backend_remote/service/doc/remote-service-contract.md#a-call-that-is-listened-to)):

```js
// an app that needs one instance of a service: the one the account holds, made when it holds none
await serviceStore.instanceOfTemplateEnsure('conversation');           // { code, data: instance }

// the service as a component works it: no backend named, no id kept
const service = serviceStore.handleGet({ templateName: 'conversation' });
await service.call('modelList', {});
await service.stream('chatCompletionCreate', { request }, {             // a stream api: its frames as they are made,
  onFrame: (frame) => {}, signal, secret: { apiKey },                   // the promise answers the api's own result
});
const harness = (await service.libraryLoad('harness')).data;            // a library of the module the service brings

// an api answered to anybody, asked without a session (the page of whoever holds a link of a service)
await serviceStore.publicCall(serviceId, 'roomGet', { token });
```

- **`apiStream(target, api, params, { onFrame, signal, secret })`** (and `handle.stream`): the page opens the channel of the backend once and keeps it while calls listen ([`service-channel.js`](../backend_remote/service/comp-mdx/backend/service-channel.js) of the driver); each call is made over https and names the channel. A channel that broke is opened again and the call made once more. `signal` gives the call up: the page stops listening (`-11`). **Where a backend has no channel** (the local backend of a desk; a declared one that says so) the call is answered all the same: its job is read until it is done, and no frame arrives. A component is written once for both.
- **`secret`** (`apiCall(…, option)`, `apiStream(…, option)`, `handle.call(api, params, { secret })`) is what a call carries that no backend keeps: a key of the person's own. The store hands it on and keeps nothing of it; where the person's key lives in the page is the component's ([ai-utils](../package/ai-utils/doc/README.md#a-service-that-asks-the-model)).
- **`libraryLoad(target, libraryId)`** loads the federated module the template of the target brings (`template.module`, once per build of it) and answers the export its declaration names for that library (`expose.libraryList`). `moduleCompLoad(target, compId)` answers a panel or a further component of it the same way (`{ component, define, template }`). The event `serviceApiStreamRequest` is `apiStream` for a component that reaches the store through the event layer (`data: { target, api, params, onFrame, signal, secret }`).
- **`publicCall(serviceId, api, params, backendId?)`** asks nothing of an account: no session, no registry. The backend is the one named, else the first a doc page declares.

### Two code tables

Every answer is `{ code, message, data }`, from either sort of backend. The numbers are the backend's own:

| | the local backend | a declared backend |
| --- | --- | --- |
| its table | [Backend api](doc_page_impl_service_backend.md#backend-api): `0`, `-1` … `-7` | that of its type; for a backend service subsystem of the remote backend: [request rules](../backend_remote/service/doc/remote-service-contract.md#request-rules) |
| nobody is signed in | (nobody signs in) | `-7` |
| refused, with `data.reason` | `-2` the caller may not call the api | `-8` |
| not reached | `-5` (the development server's answer) | `-9` |

The store reads three codes of a declared backend, whatever its type, since they are the page's own (the auth layer and the remote storage read the same): `-7` without a reason (the session ended: the backend is asked again), `-8` (refused: `data.reason` is kept as the reason of the backend) and `-9`. A component written for both sorts reads `data.reason` where an answer has one.

## Dashboards in the registry

A dashboard is a component of the [registry](doc_page_impl_mdx_comp.md), so a document places it like any other component block, and its component id names it: **`service/{templateName}/{dashboardId}`**, the template the instances it may show were created from, and their dashboard. The id is also its tag name in a document, so no `compRegistry` entry is needed and a new template needs no change of the page:

````md
<!--renderComp=service/todo-list/default-->
```asset
store: local
itemId: w55iq8kq3x2
```
````

The template name is matched against the `template.name` every instance recorded when it was created, not against the template folders: the dashboard itself is the instance's own, so a block keeps showing its instance when the template is renamed, gets a new version, or is removed. The template is only consulted for what an unbound dashboard shows in its head (its label and icon) and for whether there is anything to choose. The registry finds a component by its id in `compById`, and falls back to the dashboards: every lookup of a definition by id goes through one function, `compDefinitionGet(compById, compId)` (`registry/comp-definition.js`), which returns the registered definition or, for an id of the form above, the dashboard's definition (`serviceDashboardDefinitionGet`, cached per id). The definition is built from the id alone and is the same for every template: it exists while the backend is down or the template is unknown, so the block still renders its frame and says what is missing; what the instance declares (its label, its dashboards, its module) comes from the backend at render time through the store. It is `compDefine(ServiceDashboardHost, …)` with:

- `componentType: 'serviceDashboard'` and `meta.isServiceDashboard` (with `serviceTemplateName`, `serviceDashboardId`): what tells a dashboard from other components.
- `placementList: ['commentBlock', 'serviceSettings']`: a block of a document, or the Services tab.
- `isAssetAware`, `meta.isAssetOnly`, `meta.assetSaveMode: 'inPlace'`: its data is an asset item ([Dashboard state](#dashboard-state)), the way ExcelUniver's is ([Asset-only and not-in-doc](doc_page_impl_mdx_comp.md#asset-only-and-not-in-doc)).
- `meta.isEditSourceAccepted: false`, `meta.isEditEnterButtonOnly: true`, no edit modes: a dashboard changes its own data while it is read, so there is nothing to edit in an edit session, and a click on it in edit mode works the dashboard instead of opening the block ([Asset-only components](doc_page_impl_edit.md#asset-only-components)).
- `sourceDefaultCreate`: a new dashboard's data, bound to no instance.

### Dashboard state

The data of a dashboard block is the instance it shows and the dashboard's own state, yaml in an asset item (`service-dashboard-data.js`):

```yaml
serviceId: w55iq7goisz     # the instance; '' for a dashboard bound to none
state:                     # the dashboard's own state, any mapping: what it shows, not what the instance keeps
  filter: open
```

A dashboard keeps its local state there and nowhere else (a search, a chosen tab, a sort order), so the document opens it as it was left; the instance keeps its own state in its own folder or in its infra services. The item is written **in place** (`DocAssetStore.itemUpdate(store, itemId, { text }, 'inPlace', 'dashboard state')`): the state is the dashboard's present, not a history of versions. The writes of one item go one after another (each needs the hash of the head the previous one made). The state cannot be written, and the dashboard is told why (`config.state.unavailableReason`), when the block has no asset item (inline data), reads a pinned version instead of the head, the item is locked, or the store is not writable (a build). The data is never written inline in a document: a dashboard's state changes while it is read, and a document must not change while it is read.

## The dashboard frame

`ServiceDashboardHost` (`comp-doc/service/`) is the frame of every dashboard. The frame, not the dashboard, owns what every dashboard needs the same way:

```text
[icon] Todo list · Todos   [example todos ▾]  ● ready ↻
┌──────────────────────────────────────────────────┐
│ the dashboard, or why it cannot show              │   min-height: the dashboard's heightMin
└──────────────────────────────────────────────────┘
```

- **The choice of the instance, always shown**: every instance created from the template, plus the bound one marked `(not found)` when it is gone, so a dashboard is never stuck on an instance it cannot leave. Choosing reports `serviceBindRequest`; the select is disabled with the reason when the state cannot be written.
- The labels and the icon of the instance's own script, or of the template while no instance is bound.
- The state of the backend and of the instance (`ready`, `waiting`, `starting`, `backend down`, `not found`, …, with the message as its tooltip) and the refresh button beside it, which asks the backend again.
- What keeps the dashboard from showing (`dashboardProblemGet`), in place of the dashboard, with the head still usable, so the reader can fix it from there.
- The room the dashboard needs (`heightMin`), so the page does not jump while the module loads.

**A dashboard that has shown stays while the backend goes down**: its calls answer -5 and the head says `backend down`, so the reader keeps what is on screen. **A dashboard is mounted again when it is bound to another instance** (keyed by the service id), so a dashboard reads its instance once and never has to notice a change of instance. A dashboard that throws while rendering is caught by an error boundary and shown as `moduleError`: one block failing, not the page.

### Dashboard props

The dashboard receives the common props of a component, `{ data, config, onEvent }`:

```text
data                { state }                     the dashboard's own state (Dashboard state)
config.placement    'commentBlock' | 'serviceSettings' | 'serviceConsole' (the console of a backend service subsystem draws
                    the panel a template brings for an instance: ../backend_remote/service/doc/README.md#the-panel-a-service-brings)
config.service      { templateName, dashboardId, serviceId,
                      instance,                   the instance as listed: { name, status, health, dependencyStatusList,
                                                  template, config, expose, … }
                      template,                   the template of that name as listed, when there is one (information
                                                  only: the instance does not depend on it)
                      backendStatus }             'up' | 'down' (shown dashboards stay while it is down)
config.state        { isWritable,                 whether dashboardStateSetRequest can be written
                      unavailableReason }         why not ('' when it can)
onEvent(type, data) the events below; every one is answered with a promise of { code, data, message }
```

### Dashboard events

The frame wraps the dashboard's `onEvent`: every report carries `data.dashboard = { templateName, dashboardId, serviceId, state }`, what the block shows now. The events go through the [event layer](doc_page_impl_event.md) to the `service` route (`DocServiceStore.eventHandle`); a place that keeps the state elsewhere (the Services tab) answers the bind and the state first, as its local handler.

| event | data | answer |
| --- | --- | --- |
| `serviceApiCallRequest` | `{ api, params, target?, secret? }` | a sync api: the call's own result, `{ code: 0, data }` or its failure; an async api: `{ code: 0, data: job }`. without `target`, the dashboard's own instance ([From a dashboard](doc_page_impl_service_kernel.md#from-a-dashboard)). with one, answered to any component ([What a component is handed](#what-a-component-is-handed)). `secret`: what the call carries beside its parameters and nobody keeps (a key pasted into a panel), sent as the secret of the call, never as a parameter |
| `serviceJobGetRequest` | `{ jobId, serviceId? }` | `{ code: 0, data: job }` (status, progress, the result once done); `serviceId` names the instance of a job that is not the dashboard's own (`job.serviceId`) |
| `serviceResolveRequest` | `{ target }` | `{ code: 0, data: instance }`: the instance a call of the target goes to, as listed |
| `dashboardStateSetRequest` | `{ state }` | the state written into the block's asset item, the instance kept |
| `serviceBindRequest` | `{ serviceId }` | the block bound to the instance (reported by the frame), the state kept |
| `serviceRefreshRequest` | | every backend asked again: the local one, and the ones the doc pages declare |

### Calling the apis

**A dashboard calls the apis of its own instance unless it names another**: a call without a target goes to `data.dashboard.serviceId`, which the frame adds, so a dashboard never names its own instance, and it never knows the url of the backend; a call with a target goes to the instance it names ([From a dashboard](doc_page_impl_service_kernel.md#from-a-dashboard)). The example's helpers (`note-db/dashboard/src/service-call.js`, copied by `todo-list`) show the whole contract in a few functions:

```js
const result = await onEvent('serviceApiCallRequest', { api: 'todoList', params: { query } });
if (result.code !== 0) { /* -1 failed, -3 no such api, -4 not ready, -5 backend down, -6 timeout, -7 an infra unavailable */ }

// an async api: the job, then the job asked for until it is done (serviceJobRun)
const started = await onEvent('serviceApiCallRequest', { api: 'reindex', params: {} });
const job = await onEvent('serviceJobGetRequest', { jobId: started.data.jobId, serviceId: started.data.serviceId });   // every 300 ms
// job.data.status === 'done' -> job.data.result is the call's own { code, data, message }

await onEvent('dashboardStateSetRequest', { state: { ...data.state, query } });
```

### Dashboard conventions

- **The frame owns the instance.** A dashboard never offers a choice of its own instance or reads one from its state; it shows the one in `config.service.serviceId`, and is mounted anew for another. The other instances it uses are named by targets, by template or by infra name unless the reader must choose one.
- **Every call can fail.** A dashboard shows the message of a failed call where the call was asked for, keeps what it showed, and does not retry by itself; -5 needs no message of its own, the head already says it; -7 says which infra service is missing.
- **Local state goes into `dashboardStateSetRequest`**, and only what should be there when the document is opened again; what the instance keeps is asked from the instance. A dashboard that cannot write (`config.state.isWritable` false) still works, without remembering.
- **The ui follows the page's rules**: compact, contenteditable for text that switches to edit mode, confirmations in place (no browser dialogs), no layout jump while loading (`heightMin`).
- **Styles are prefixed with the template's name** (`todo-list-…`) and use class selectors only: the module's stylesheet joins the page's. Every instance adds its own stylesheet, keyed by the folder its module is served from, since copies may differ.
- **One react**: a dashboard uses the page's react ([Dashboard module](#dashboard-module)) and bundles everything else it uses.

## Dashboard module

The dashboards of a script are one federated module (module federation, after `react-lazy-load`), built by `@originjs/vite-plugin-federation` in the `dashboard/` folder. **Every instance has its own**: its `dashboard/` is a copy of the template's, served by the backend from the instance's `dashboardRemote.dir`, and loaded by the page per instance (`moduleByServiceId`), so two instances of one template run two modules, which differ once one copy is changed and rebuilt. The template's `dashboard/` is the source the copies come from; the page never loads it. The page is the host but is not built with the federation plugin; it speaks the container contract itself (`lib/doc-service-federation.js`):

```text
const container = await import(`${endpoint}/instance/dashboard/${serviceId}/${entry}?t=${timeBuilt}`)
await container.init(shareScope)          // react, react-dom: the page's own, { [version]: { get, loaded, from: 'host' } }
const factory = await container.get(module)
const module = factory()                  // { TodoListDashboard, TodoListConfigDashboard }: dashboardList[].export
```

The url carries the build time of the entry, so a dashboard rebuilt while the page is open is a new url and is loaded anew at the next listing; a container is loaded once per url, and a failed load is not kept, so the next attempt loads again. **The page shares `react` and `react-dom`, and `mobx` and `mobx-react-lite`** (a module that draws observable state of the page, or hands the page a store of its own, must run on the page's copy), and a remote declares them shared with `singleton` and a loose `requiredVersion` (`^19.0.0`), so a dashboard renders with the page's react: hooks, context, and events work across the two. The build of a remote follows from how the page loads it (`note-db/dashboard/vite.config.js`):

- `base: './'` and `build.assetsDir: ''`: every file at the top of `dist/` beside `remoteEntry.js`, because the plugin writes the chunk paths relative to the build root and the backend serves the build under a path the page decides.
- An `index.html` entry: the plugin needs one, even though nothing loads it.
- `build.target: 'esnext'` (top-level await, `import.meta`).
- **The module adds its own stylesheet**: the dashboard module imports its css as text (`?inline`) and adds a `<style>` element once. The plugin's own stylesheet loading joins the stylesheet url wrongly for a page whose host has no dot in its name (`localhost`), so a remote emits no css file of its own.

The build is not part of the repository (`dist/` is ignored); an instance whose module is not built shows `moduleNotBuilt` with what to build (its own `dashboard/`). Building the template's copy first means every instance created afterwards starts with a built one.

**The module of a template of a declared backend** is the same thing served elsewhere: one per template and build, at the address its provider registered ([the module of a template](../backend_remote/service/doc/remote-service-contract.md#the-module-of-a-template)), loaded by `remoteModuleLoad(entryUrl, moduleName)` (exported by the package; what `libraryLoad` and `moduleCompLoad` use). Beside dashboards and components it may hold **libraries**: exports that are no component, code the page runs to work the service (the harness of a conversation service). So the client code of a service is updated by its service, and no page is built again for it.

## The Services tab

The settings panel has a tab **Services** (`comp-doc/settings/ServiceSettings.jsx`; the part of the declared backends: `ServiceBackendSettings.jsx`). It shows **one view at a time, under a path**: the path bar on top (the `PathBar` of `@wwf971/react-comp-misc`, which the host injects as `config.components.PathBar` beside `ConfigPanel`; without it the segments are plain links), with the refresh of the registry beside it. The overview holds only cards; a card opens the view of what it shows, under the overview; the first segment of the path, `overview`, goes back. A link to a template or an instance anywhere in a view (an instance's template, a template's instances, a consumer in the routing table, an instance chosen in a config dashboard's frame) opens that one's view. The view is kept in memory (`DocServiceStore.settings.view`, with `templateIdSelected` / `serviceIdSelected`): closing and opening the panel comes back to it; a view whose template or instance is gone says so, with the way back.

| path | view |
| --- | --- |
| `overview` | cards: **Backends** and **Relies on** (when a doc page declares a backend or relies on a service), **System** (Server status, Infra routes, Logs), **App templates**, **Infra templates**, **App instances** (with **+ New**), **Infra instances**; a line linking to the server status when the backend has problems |
| `overview/server-status` | the backend: the registry's counts, when it started, its config file, the kernel's tick, the logging infra service and the kernel's log buffer, the doc pages mounted, the problems of the scan and of the kernel |
| `overview/infra-routes` | the routing table of the kernel |
| `overview/logs` | the records of the kernel log |
| `overview/new-instance` | a new instance: the ready templates as cards (App templates, Infra templates), the one clicked chosen (outlined), then its name, description and **Create** |
| `overview/service-template-{templateId}` | one template: its head (icon, name, kind, origin), its detail, **New instance from …** |
| `overview/service-instance-{serviceId}` | one instance: its head (icon, name, kind, status), its detail, its config dashboard |
| `overview/backend-{id}` | one backend a doc page declares: where it is and who is signed in, why it cannot be asked and the one thing to do, what the doc pages rely on there, its templates and the instances of the account |

```text
[overview / service-instance-w55j3ztn3rq                                   ] ↻
  ✓ example todos  service instance  app  ● ready
  instance example todos w55j3ztn3rq [app] · created from todo-list (template …, version …) · the current
  version of the template · origin [page example] …/service-app/todo-list-inst-w55j3ztn3rq · status ● ready ·
  health ◎ healthy · execution passive · description · script
  Dependencies   infra name  status       routed to      required  when unavailable
                 sqlite      ● available  sqlite (auto)  [x]       [report ▾] ×
                 [an infra name…] [+ Add]  [ ] dynamic allowed  [Save] [Reset]
  Hooks · onCreate ran 10-29 05:41:58     hook  status  when  seconds  message   (the latest 10)
  Lifecycle      [Disable] [Delete]  → delete example todos? … its folder is kept as .deleted-… [Delete] [Cancel]
  apis · the config dashboard

[overview                                                                    ] ↻
  System            [Server status ● up] [Infra routes 6 names] [Logs logging ●]
  App templates     [note-db notes app built-in ● 2 instances] [todo-list productivity/task app page example ● 1]
  Infra templates   [logging infra built-in auto ● 1] [cognito-auth connection/auth …] [sqlite storage …] …
  App instances     [example notes app page example ● ◎ ready] [reading list …] [+ New]
  Infra instances   [logging (auto) infra auto ● ◎ ready] [sqlite (auto) infra auto ● ◎ ready]
```

- **Without a backend** the tab holds only a notice, in the middle of the tab both ways: an error box when the backend is down (the reason the plugin gave, how to start it, **Retry**), a plain remark when the page has none (no `service` section, or a build), a running status while the first answer is awaited. The views of the local backend need it up.
- **Backends** and **Relies on**: the two groups a page has when a doc page declares a backend or relies on a service ([Service backends of a page](#service-backends-of-a-page)); a page whose doc pages declare none shows the tab as before. They stand first in the overview, which is then shown whatever the local backend is in (its own groups only while it is up, and its server status as the card **This machine** of Backends).
  - **Backends**: a card per backend: this machine (`local`, its state; it opens the server status, or the notice above), then each declared one with its label, the doc page that declares it, its type and its state in a few words (`up`, `signed out`, `refused`, `not reached`, `type missing`, `bad config`). What did not read of a `service.yaml` or a `service-backend-type.yaml` is listed below the cards, with its file.
  - **Relies on**: a card per requirement: the template, the backend it resolved to (`at Cloud`), `optional` when the doc page works without it, its state (`met`, `no instance`, `not allowed`, `no such template`, `no backend`, or the state of its backend) and under it the one thing to do (`make the first one`, `sign in`, `see the backend`). It opens the view of its backend.
  - **The view of a declared backend**: its facts as labels with their values at the right (its address and whatever its config says, its type, the doc page that declares it, who signs in, the account, who it serves as its status says); while it cannot be asked, a notice with why and the one action (**Sign in to {provider}**, which opens the sign-in of the auth layer; **Ask again**); the requirements it answers, each with **New** while it has no instance; its **templates** as a table (label, name, kind, the instances the account holds of how many it may, **New**, which makes an instance at once with the name and the config the backend gives; where one cannot be made the cell says why: `one at most`, `limit reached`, `not allowed`, `not ready`); the **instances** of the account as a table (name, template, state, when it was made, **Disable** / **Enable**, **Delete**, which lights the row and asks under the table before the instance is removed). The backend is asked again after each write and by the refresh beside the path.
- **Server status** (formerly the backend line): its status, the number of templates and instances, how many doc pages the kernel mounted (their alias, source `config` / `page`, default flag and folder as the tooltip, and in a small line below: alias, a `config` / `page` badge, `default`, the folder; the tooltip of each lists its service folders and whether they exist), the kernel's reconcile tick and count (the last reconcile time as tooltip), the state of the logging infra service (`loggingStatus`, with the buffer count when records wait in the kernel's buffer; the flush counts as tooltip), the refresh button; below, the kernel's `problemList` (prefixed `kernel:`), a log flush error, and the problems of the scan, each in the error color.
- **Service templates** (overview cards, a view each): two groups, **App templates** and **Infra templates**, one card per template (its icon, its name, a kind badge, an origin badge: `built-in` = shipped by the package, `page {alias}` = a doc page's service folder, `folder` = a plain folder of the backend config, the folder as tooltip; an infra template with `provision: auto` has an `auto` badge; its status and how many instances were created from it). Its detail: id and kind, **origin** (badge and folder path), current version id with the `+` that records a new one with a note (`templateVersionNew`; the error, if any, beside it), the versions it had, status and message, description, its script's meta; for an infra template **provides** (the infra name and the provision mode, explained) and **storage** (`expose.infra.storage`: type, versioning, operations, description); the declared **dependencies** (`expose.dependencyList`, with `optional` / `reject when unavailable`), **execution** mode (with the hook timeout), the **hooks** the script implements (`expose.hookList`), its part in the [object registry](doc_page_impl_obj.md#services) (the **types** it defines with their parents, the objects it **provides** with its capabilities, filters and cache time, the **components** of its module and what they draw, and what it **requires**, each with its status, `met`, `provided, but no ready instance serves it`, `only the fallback view draws it` or `nobody provides it`, and who meets it; a script without any says its only objects are the kernel's), the initial config, the apis, and the instances created from it (with the version each recorded when it is not the current one; a click shows the instance). **New instance from {name}** opens the creation in place (a name, a description; the template is fixed); it is disabled with the reason for a template in `error`.
- **Infra routes**: the routing table of the kernel, one row per `infraList` entry: the name (with its storage type as a badge, the storage described in the tooltip), its status (`available` / `unavailable` / `not provided`, the message as tooltip), the **current instance** (a link opening its view; an `auto` badge when the kernel provisioned it; an `explicit` badge when the route was made current from the tab), the providers count (the providers listed in the tooltip), the consumers (links to their cards, `?` after an optional one; `the kernel` for the kernel's own `logging`), and the templates that provide the name (links, with `(auto)` for `provision: auto`).
- **Service instances** (overview cards, a view each): groups **App instances** and **Infra instances** (the former System / Custom groups are gone: the page's own features are no services, and an infra instance provisioned by the kernel is marked `auto` instead), one card each (the instance's own icon, its name, its kind badge, an `auto` badge for a provisioned one or its origin badge otherwise, then its lifecycle status dot, its **health ring** — `healthy` green, `degraded` amber, `unhealthy` red, `healthMessage` as tooltip — and the status word, `waiting` included in the kernel's blue); a `+ New` card in the App group opens the creation with a choice of the template, app and infra templates in two option groups (the template chosen in the other area first). Its detail: id, kind, `auto · required by …` for a provisioned instance, **created from** (the template's name, a click showing it, the recorded id and version id, and how the template stands now: the same version, a newer one, renamed, or gone), **origin** (badge and folder path), status (with the message, and `disabled` when it is), **health** (ring, word, message; what the script reports when it differs), **execution** mode (`passive` / `resident`, whether the resident thread is running, the queue length and the api running), description, its own script's meta; for an infra instance **provides** (the name, its status and providers count), **storage**, **route** (whether it is the current instance of the name — `default` or `explicit` — or which one is, with **Make current** (`infraRouteSet(name, serviceId)`, only for a ready instance) or **Default route** (`infraRouteSet(name, '')`, when the route is explicit)) and **consumers** (links to the instances depending on the name, the kernel included). Then:
  - **Dependencies**: a table of the effective `dependencyList`, each with its status from `dependencyStatusList` (`available` / `unavailable` / `not provided`, the message as tooltip), the instance the name is routed to (a link opening its view), a `required` checkbox, a `when unavailable` select (`report` / `reject`) and a remove button, edited in place as a draft: a name is added from a text box with the infra names the registry knows (`infraList[].name`) as completion, or typed; `dynamic allowed` toggles `isDependencyDynamicAllowed`; **Save** (enabled while the draft differs, with the remark that saving restarts the instance) calls `instanceDependencySet`, **Reset** drops the draft; a name not saved yet shows `not saved`. The editor is mounted again when the backend's list changes, so a saved list shows as it is now.
  - **Hooks**: the `hookRecordList` as a compact table (hook, status, when, seconds, message), latest first, the latest 10 (the count of all beside the title), with `timeCreateHook` in the title.
  - **Lifecycle**: **Disable** / **Enable** (`instanceEnableSet`), and **Delete**, which asks in place (the instance is stopped, its `onDestroy` hook runs, its folder is kept as `.deleted-{dirName}-{time}`) before `instanceDelete`.
  - its **config object** (`serviceConfig:{serviceId}`, which the kernel provides for every instance), drawn by the view of configurations: a form of its script's config keys, saved through the object registry, the instance restarting with it ([The config of an instance](doc_page_impl_obj.md#services)); an infra instance without dashboards has it too.
  - the apis of its own script, its item rows, and its **config dashboard** (its script's dashboard of purpose `config`), rendered through `RegisteredComp` with placement `serviceSettings`. There the dashboard is bound by the card, not by an asset item: the tab's local handler answers `serviceBindRequest` by opening that instance, and keeps `dashboardStateSetRequest` in memory (`settings.stateByServiceId`). An infra instance without dashboards says so instead.
- **Logs**: the records of the kernel log, newest first: filters for the principal (from `logFacetGet`: `kernel`, each service by its instance name with its id, `page`; with counts), the feature (from the facets), the lowest level, a text (searched in the message and the data; sent on Enter or when the box is left), a limit; a line saying where the records come from (the logging infra instance by name, or the kernel's own buffer while no logging instance answers) and how many of the total are shown; a table (time, level, principal, feature, message, data — the data folded into one line with the whole JSON as tooltip, unfolded by a click); a refresh button in the title. The table keeps its room while a query runs, so the area does not jump; the facets and the first query are asked once when the tab is first shown with the backend up.

The creation says what will happen (the template folder copied into `{templateName}-inst-{serviceId}` of the instance folder of the template's kind, of which doc page, and the dependencies the instance will wait for when a required one is not available, which the kernel provisions from an `auto` template) and, once created, opens the new instance's view. When several doc pages are mounted, an instance of a doc page's template goes to that doc page, an instance of a built-in template to the page's main doc page; no choice is asked in the form.

Every card of the tab is one `ServiceCard` with the same five slots in the same order (icon, name, group, badges, status), each a row of the card list's grid (`grid-template-rows: subgrid`): a row of slots is as tall as its tallest slot among the cards of that row, and an empty slot keeps the row, so a name on two lines, a group path or a wrapped badge line moves every card of the row alike and the slots of neighbouring cards always line up. The tab's tables, badges and small texts use the shared classes (`doc-badge-outline`, `doc-button`, the muted texts) and the tab's own `doc-service-table` grid (`comp-doc/service/DocService.css`): a text column wraps, a table whose fixed columns do not fit the panel scrolls sideways rather than widening it.

## Creating a dashboard

In edit mode the insert menu has a row **Services**: every dashboard of every template with dashboards the backend knows (`DocServiceStore.dashboardInsertList`), under `service/{templateName}/{dashboardId}`, named `{script label} · {dashboard label}` with the dashboard's description, found through the search like the components. An entry is asset-only: choosing it creates the dashboard's data as an asset item, bound to no instance, and writes the reference block ([creating a block](doc_page_impl_edit.md#floating-controls), [asset-only components](doc_page_impl_edit.md#asset-only-components)); the reader then chooses the instance in the frame's head. Without a backend the row is absent: a dashboard of a template the page does not know cannot be offered, though one written by hand renders and says what is missing.

## Example and playground

The package ships its templates in `built-in/`: the app template `note-db` (`built-in/service-template-app/notes/w4wp4t0czko--note-db/`), notes in a sqlite database of each instance's folder (the older way: a service keeping its own state), with the dashboards `default` (list, search, add, edit in place, delete with an in-place confirmation; the search is the dashboard's state), `config` (the instance's config and the template it was created from, the database's numbers, a setting, and `reindex`, an async api slowed down to three seconds that shows the queue), and `stat`, which also shows the calls between services: it resolves another instance of the template, reads its numbers, and asks its own instance's `noteImport` to copy its notes, which calls the other instance as a service; and the infra templates (`built-in/service-template-infra/`): `logging` and `sqlite`, provisioned by the kernel, and the connections `aws-connection`, `google-drive`, `cognito-auth` and `postgres-connection`, which need accounts of their own, so the example has no instance of them.

The example doc page has a template of its own, `todo-list` (`example_doc/.doc-page/service-template-app/productivity/task/w55iiudjq5y--todo-list/`): a stateless app service on the sqlite infra service, backed up through the local-backup infra service, with the dashboards `default` (the todos) and `config` (its database in the infra: dependency status, versions, checkout; its backups: create, bring back, remove). Its instances and those of `note-db` are in `example_doc/.doc-page/service-app/` (two of `note-db`, one of `todo-list`, each with its own copy of the script and the dashboards; the ignore file of the folder keeps their files and ignores their databases, their builds, their records and every new instance); the kernel provisions `sqlite`, `local-backup` and `logging` into `example_doc/.doc-page/service-infra/`, ignored but for its `.gitignore`, and the backups go to `example_doc/.doc-page/service-backup/`, ignored as well. [Service Instances](../example_doc/service-instance.md) places four `note-db` dashboards: two bound to the instances, one bound to an instance no folder holds, one of a template the backend does not have; [App Services, Infra Services and the Kernel](../example_doc/service-kernel.md) places the two `todo-list` dashboards and the Backups dashboard of the local-backup instance, and walks through the kernel. Their asset items are tracked, so using them changes them in place (`git restore example_doc/.doc-page/asset` undoes that).

[Playground](../example_doc/playground/playground.md) is a document for trying things out, services and assets alike; its folder is ignored by git with everything in it, so the committed repository shows it as missing until it is created.
