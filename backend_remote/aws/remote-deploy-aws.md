<!-- The design of the deployment service on AWS: which resources hold what, the rows of its table (products among them), the keys of its buckets, the edge that answers every target (and the ways in and the entry of a product), how a build, a release and a visitor run, how a domain is attached. Parent document: @react-doc/backend_remote/README.md. What the service is and answers: @react-doc/backend_remote/deploy/doc/README.md and remote-deploy-contract.md. Its code and scripts: @aws_oa/_doc_page_deploy (doc_page_deploy_impl.md there says how to deploy and test it). -->

# The Deployment Service on AWS

The backend of the [deployment service](../deploy/doc/README.md) on AWS. It is built as the [code service](remote-code-aws.md) and the [vault service](remote-vault-aws.md) are, on the same frame: an HTTP API in front of one function that answers requests, a second function that does the long work, a DynamoDB table. It adds **the edge**: one CloudFront distribution that answers every target, deciding at each request by a function and a key value store. Nothing of it runs while nobody asks, and nothing has a fixed fee.

<!--renderComp=DiagramText-->
```text
 the portal (a page)                a builder                      a visitor
     │ https, Bearer {token}            │ invokes the function         │ https
     ▼                                  │ (the maintenance door)       ▼
┌──────────────────┐                    │                    ┌──────────────────────┐
│ API Gateway      │                    │                    │ CloudFront  --edge   │
│ http api         │                    │                    │  the edge function   │ reads
└────────┬─────────┘                    │                    │  at every request ───┼──► the key
         ▼                              │                    └──────────┬───────────┘    value store
┌──────────────────┐ ◄──────────────────┘                               │ the object it named
│ Lambda  --api    │ ──────────► the api functions of the code          ▼
│ a request: 29 s  │   peers     service and of the vault service  ┌──────────────────────┐
└───┬──────────┬───┘   (the door between subsystems)               │ S3 --edge            │
    │ rows,    │ starts an action                                  │ the files of every   │
    │ objects, ▼                                                   │ release; the page of │
    │ entries ┌──────────────────┐ ───────────────────────────────►│ the way in           │
    │         │ Lambda  --worker │  puts the files of a release    └──────────────────────┘
    │         │ an action: 900 s │
    ▼         └───┬──────────────┘
┌──────────────────┐ ┌──────────────────────────────────────────────┐
│ DynamoDB --data  │ │ S3 --data: the source and the bundle of      │
│ every row        │ │ every build                                  │
└──────────────────┘ └──────────────────────────────────────────────┘
```

## The resources

Every name is `{prefix}--{name}` (`@aws_oa/doc/aws_oa.md#sub-project-namespace`), the prefix that of the sub-project (`alice123-2026-doc-page-deploy`).

| resource | name | what it is for |
| --- | --- | --- |
| DynamoDB table | `--data` | every row of the service |
| S3 bucket | `--data` | the source and the bundle of every build. Private; a builder reads and puts through signed urls |
| S3 bucket | `--edge` | what the targets show: the files of every release, and the page of the way in. Private; read by the edge distribution only |
| CloudFront distribution | `--edge` | the address of every target |
| CloudFront function | `--edge` | decides, at every request of a visitor, what it is answered with |
| CloudFront key value store | `--edge` | what the function decides by: the entry of every target, the hosts, the secret of the way in |
| Lambda function, its role | `--api`, `--api-role` | answers a request of the contract, at every door |
| Lambda function, its role | `--worker`, `--worker-role` | carries out one action |
| API Gateway HTTP API | `--api` | the address of the service: CORS, the JWT authorizer, the rate limit |
| groups of the user pool | the roles of its access rules (`doc-page-user`, `doc-page-manage`) | who may use the portal, and who changes what every account shares |
| S3 bucket, CloudFront distribution | `--site` | the built page of the portal |

The user pool and the user table are those of `_0_auth_cognito`.

## Who is served

As for the [code service](remote-code-aws.md#who-is-served), by the same code. Three things differ, as the [contract](../deploy/doc/remote-deploy-contract.md#who-is-served) says:

- **`GET /gate/info` has a route of its own without the authorizer**, beside `GET /status`: anybody is answered.
- **`POST /gate/enter` is behind the authorizer and asks for no role**: any token of the user pool, an account that is not disabled. The frame has a scope for it (`SCOPE_SIGNED`).
- **`POST /gate/link/enter` has a route of its own without the authorizer too**: an [account link](../account-link/doc/README.md#the-deployment-service-a-product) is its credential, and the service reads it itself (the row of the link in the user table, the roles its account holds now from the user pool: `cognito-idp:AdminListGroupsForUser` in the role of the api function). No path below `/l/` is routed: the service has no link door.
- **What every account shares is another level of the access rules** (`system`, beside `use`): the handler asks the frame whether the account of the request is served there (`access_check(ctx, LEVEL_SYSTEM)`), with the roles and the claims the request came with. The door between subsystems is refused there; the maintenance door is let through.

**The two doors without a token** are the function invoked directly ([a request, an action](#a-request-an-action-a-builder)): the maintenance door (`kind: "maintain"`: a builder, a script), and the door between subsystems (`kind: "peer"`). Who may invoke a function is IAM's to say.

### The door between subsystems

The service asks the code service and the vault service by **invoking their api functions with a peer event**: `{ kind: "peer", userId, method, path, args }`. The function answers the route as that account, and answers no route of the maintenance door (`@aws_oa/aws_utils/remote_service_util.py`: `request_peer`). The two roles of this service are allowed `lambda:InvokeFunction` on exactly those two functions. So no token travels between services, no api of a service is asked over the internet by another one, and the code service and the vault service still know nothing of deployments.

## The table

One table, `pk` + `sk`, both texts, no index.

| pk | sk | the row |
| --- | --- | --- |
| `u#{userId}` | `env#{environmentId}` | an environment: its libraries (id, name, type, revision), its revision |
| `u#{userId}` | `dep#{deploymentId}` | a deployment: its workspace (ids, name), its environment, who sees it (`view`, `viewHistory`, `viewEpoch`), its portals, what it builds of its doc pages (`pin`: live, or a version of each) |
| `u#{userId}` | `build#{buildId}` | a build: its status and history, its source and environment as frozen, its param, what a builder is told (`order`), who took it (`takeId`), its result |
| `u#{userId}` | `target#{targetId}` | a target: its type, its key, what it shows (`releaseId`, `deploymentId`, `buildId`), the action at work on it. A target of the type `product`: the product it is made for (`productId`), and the parts it shows as they were placed (`partList`: path, deployment, build) |
| `u#{userId}` | `release#{releaseId}` | a release: its target, deployment and build, its status and history. Of a product: `productId`, and its parts as they were placed (`partList`) |
| `u#{userId}` | `product#{productId}` | a [product](../product/doc/README.md): its parts (`partList`: path, deployment id), the role it names (`role`), its entry (`entryPortalId`), its ways in (`gateList`), the epoch of who is let in (`epoch`), its upgrade (`upgrade`: its builds, its targets, how it goes) |
| `u#{userId}` | `address#{addressId}` | an address of a target of the account |
| `k#{key}` | `-` | which target a key is of: `userId`, `targetId` |
| `h#{host}` | `-` | which address a host is of: a host is one address, whoever asks |
| `q#build` | `{time}#{userId}#{buildId}` | the builds that wait for a builder, the oldest first |
| `s#domain` | `{domainId}` | a domain: shared by every account |
| `s#address` | `{addressId}` | an address of an endpoint of the backend: shared |
| `s#offer` | `{templateId}` | which environment the owner of a template offers to its instances: `ownerId`, `environmentId` |
| `a#{userId}` | `{actionId}` padded | an action |

- **What an account holds is one query** (`u#{userId}`). What every account shares has partitions of its own (`s#…`).
- **An offer is a pointer, the environment stays a row of its owner.** `environment/offer/set` writes the list into the environment and the pointers in one transaction. A deployment of another account keeps `environmentId` and `environmentOwnerId`; at every check and build the pointer of the template of its workspace is read, then the row it names, and an environment that no longer lists that template is not found. Nothing of another account is ever written.
- **The libraries of an offered environment are read at the door between subsystems as their owner**: the peer event names the owner as the account, and `forUserId` the account that builds, which the code service answers for a shared library only.
- **A key and a host are rows of their own**, written with the thing they name in one transaction, on the condition that they are free. The way in finds the target of a key without knowing whose it is.
- **The queue of builds is a partition sorted by time.** A builder takes the first row: one transaction removes it and turns the build to `building` with a `takeId`, on the condition that the build is still `queued`. Two builders never take one build.
- **A target turns to a release by one write of its row**, on the condition that the action that placed the files still holds it. The row is the truth; the edge is told after.
- **A product is one row, and names what it is made of.** Its parts are deployment ids, written with a condition that each deployment is still there, and held from then on (a deployment a product names is not removed). The role and the sign-up policies of its ways in are names of things kept elsewhere: the groups of the user pool, the section `signUp` of the shared config, which the check of a product reads. No row says who holds the role: the token of a visitor does.
- **The versions a product is at are on its target**: the parts a release placed keep the versions their build read (`partList[].versionByDocPageId`, from the source of the build). An upgrade (`product_upgrade`) writes the pins, makes the builds and keeps their ids on the product; the builder ending the last of them (`maintain/build/done`) places the product, as a read of the overview does for an upgrade whose build ended otherwise (canceled, its source not read).
- **What a target shows is read as parts** (`target_part_list`): one part at the address for a target of one deployment, the parts of the product for a product target. What holds a build and a deployment, and where a deployment says it is placed, is read from them alike.

## The buckets

**Two buckets, by who reads them.** The data bucket is the service's own. The edge bucket is what the internet is answered from, through the edge only.

```text
the data bucket ({prefix}--data)
{userId}/build/{buildId}/source.zip        the source of a build: the workspace and its doc pages, as a desk has them
{userId}/build/{buildId}/bundle.zip        what a builder made of it
{userId}/build/{buildId}/file-list.json    the files of the bundle (path, size)
{userId}/build/{buildId}/log.txt           what the builder said
_system/endpoint-list.json                 what of the backend has a generated address (written by the ensure script)

the edge bucket ({prefix}--edge)
{userId}/target/{targetId}/release/{releaseId}/…     the files of one release, each at its path
{userId}/target/{targetId}/release/{releaseId}/{path}/…     a release of a product: the files of the
                                                     part at {path} (the entry part lies at the top)
_system/gate/…                                       the page of the way in
```

- **The user id first, then one prefix per kind of resource, then the id.** What is nobody's lies below `_system/`, which no user id is.
- **A release of a product is one prefix too**: every part is put below it, the entry part at its top and each other part below its path, then the target turns to all of them by the one entry. A part whose path is a file or a folder of the entry part refuses the release (it would lie over those files).
- **A release has a prefix of its own and is never rewritten.** A new release is put beside the one a target shows; the target turns to it by one entry of the edge; the old prefix is then removed. So a visitor never sees half of two builds, and nothing of CloudFront's cache has to be told: the path of every file changed.
- **No key holds a name.** A target is found by its id; its key and its hosts are rows and entries.

## The edge

One distribution answers every target, at its generated address and at every name given to one. It has one origin (the edge bucket) and one function at **viewer request**: it runs before the cache is asked, at every request.

<!--renderComp=DiagramText-->
```text
the key value store                                  the function, for GET https://{host}{uri}
t/{key}   { p: the prefix of the release it shows,     h/{host} is there -> the key; the path is uri
            g: 1 when a visitor needs the way in,      else             -> the key is the first
            e: the epoch of its audience,                                  segment of uri
            w: the words of its ways in,       ┐ a    {…}/__gate/…      -> /_system/gate/…   always
            n: the query its bare address is   │ pro- no t/{key}        -> 404
               sent on with }                  ┘ duct the path is a word of w
h/{host}  the key of the target the host names                          -> 302 {…}/__gate/?key=&gate=
s/gate    the secret tokens are signed with           g = 1, no cookie that holds
                                                                        -> 302 {…}/__gate/?key=&to=
                                                      n, the bare address, no query
                                                                        -> 302 {…}/?{n}
                                                      else              -> /{p}/{path or index.html}
```

- **What the service knows is rows; what the edge decides by is entries.** The service writes an entry when a release goes live, when the audience of a deployment changes, when a host is given or taken, and removes it when a target shows nothing. An entry reaches the edge locations within seconds, each on its own: for that long one place may still answer the old way while another answers the new one (a check of a deployment asks until the answer rests). `POST /maintain/edge/sync` writes every entry again from the rows.
- **A product target is the same entry with two more things.** Who is let in is still one bit and an epoch: the service decides at `POST /gate/enter` (the account holds the role of the product), and a change of the role raises the epoch of the product. `w` gives the ways in of the product addresses of their own (`{target}/join`), and `n` sends the bare address on to the entry of the product (`?portal=…`), so both change at once, without a build. An entry is one value of the key value store, a kilobyte: the service refuses ways in whose words would pass it.
- **Every target at a generated address shares one origin**, the one of the distribution: what a browser keeps per origin (the session a person began at a way in) is within reach of the scripts of every page placed there. That is what lets the pages of a product find the session of its way in, and it is also a reason to give a product people do not all trust each other at **a name of its own** ([Domains](#domains)): a name is an origin.
- **The way in is a cookie the function checks itself.** `POST /gate/enter` answers `v1.{expire}.{epoch}.{userId}.{signature}`, an HMAC-SHA256 over the key of the target and those parts, with the secret both the service and the store hold. The function checks the signature, the expiry and the epoch. A change of the audience raises the epoch of the deployment, so every cookie given before is turned away without a list of them.
- **The function and its mirror.** The same decision is written twice: the function (`edge/edge-function.js`, the runtime of CloudFront) and `backend/deploy_edge.py` (the service on a desk). A test runs both on the same requests, and the ensure script runs the published function at CloudFront itself, whose runtime is not the one of node.
- **Why one distribution and not one per target**: a distribution takes minutes to make and to remove, and a certificate and a record per name. With one, a target is made at once, a release and a change of who sees it hold within seconds, and a name of an attached domain is one entry.

## A request, an action, a builder

Both functions run the same code behind the door every service of the remote backend has (`@aws_oa/aws_utils/lambda_door_util.py`).

<!--renderComp=DiagramText-->
```text
the api function
  an event of API Gateway      -> DeployService.request(…)
  { kind: "maintain", … }      -> request_as(…): a script, and a builder
       POST /maintain/build/take     the oldest queued build, now building, taken
       POST /maintain/build/upload   a signed url to put the bundle to
       POST /maintain/build/done     built (the bundle is there) or failed
  { kind: "peer", … }          -> request_peer(…): no other service asks this one yet
the worker function
  { kind: "action", … }        -> DeployService.action_run()
       buildSource       the vault read through its door, each root at one revision (a doc page
                         the pin names a version of: the zip of that version, version/url); the
                         source zipped and kept; the build queued
       releasePlace      the bundle unzipped in /tmp, its files put below the prefix of the
                         release; the row of the target, then its entry of the edge
       releaseRemove, targetRemove       the prefix of a release, of a target, removed
       domainAttach, addressPlace, …     below
```

- **The service knows nothing of AWS.** `deploy_service.py` talks to a table, two stores, two peers, an edge and a host of domains it is handed (`deploy_store.py`). On a desk the same service runs on stand-ins, with the code service and the vault service beside it in the same process.
- **A builder is not a function of this service.** It is a program that has the main project of react-doc with its dependencies (`builder/builder_core.py`), run where that is: a desk (`builder_run.py`). It reaches the service by invoking the api function, and the buckets only through the signed urls of its order.

## Domains

Off unless the config turns it on (`domain.is_on`): the roles of the two functions are then given what follows, and the status says `isDomainOn`.

<!--renderComp=DiagramText-->
```text
attach example.dev   (the hosted zone must be in Route 53 of the account)
  1. one certificate (ACM, us-east-1) for every attached domain and every name below
     each: example.dev, *.example.dev. its validation records are written into the zone
  2. the edge distribution answers to those names, with that certificate
  3. the zone points example.dev and *.example.dev at the edge (alias records)
from then on:
  docs.example.dev -> a target       one entry h/docs.example.dev of the edge. nothing else.
  manage.example.dev -> a site       that distribution answers to the name too (the same
                                     certificate), and a record of its own points there: it
                                     wins over the wildcard
  api.example.dev -> an api          a custom domain of API Gateway mapped to the api, its record
```

- **A wildcard is what makes a name of a target one entry**: no certificate, no record and no deployment of a distribution per name.
- **The endpoints of the backend** are gathered by the ensure script from what the ensure scripts of the other sub-projects recorded (the site of every portal, the api of every service), and kept as one object of the data bucket.
- **Giving a name to an api changes where pages find it**: the pages of the portals name the api by its address, and are made again by their ensure scripts to name the new one. The generated address keeps working.

## What AWS answers itself

As for the code service ([what AWS answers itself](remote-code-aws.md#what-aws-answers-itself)). At the edge, CloudFront answers `403` for a file a release has not (the bucket is private and tells nobody what it holds), and `503` when the function could not run.

## Where the code is

```text
@aws_oa/_doc_page_deploy/
  backend/lambda_function.py   how the service is made of what aws gives it
  backend/deploy_service.py    every route; what the worker does; products (product_answer,
                               release_part_list_build, gate_enter)
  backend/deploy_source.py     the source of a build: a vault workspace laid out as a desk has it
  backend/deploy_check.py      what a workspace needs against what an environment provides
  backend/deploy_edge.py       what an entry of the edge is; the tokens of the way in; the decision
  backend/deploy_store.py      the peers, the key value store, route 53 and the certificate manager
  edge/edge-function.js        the function of the edge
  builder/builder_core.py      a builder
  ensure_architect.py          the resources above, ensured
  ensure_frontend.py           the site of the portal, the page of the way in
  doc_page_deploy_impl.md      the scripts, the config, the iam policy, the tests
@aws_oa/aws_utils/
  remote_service_util.py       the frame of a service: routes, who is served, the three doors, actions
  lambda_door_util.py          its door in lambda
```
