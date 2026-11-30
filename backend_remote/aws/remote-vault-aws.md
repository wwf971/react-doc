<!-- The design of the vault service on AWS: which resources hold what, the rows of its table, the keys of its two buckets, how a change of files is one transaction, how a request, an action and a request of the maintenance door run. Parent document: @react-doc/backend_remote/README.md. What the service is and answers: @react-doc/backend_remote/vault/doc/README.md and remote-vault-contract.md. Its code and scripts: @aws_oa/_doc_page_vault (doc_page_vault_impl.md there says how to deploy and test it). -->

# The Vault Service on AWS

The backend of the [vault service](../vault/doc/README.md) on AWS: an HTTP API in front of one function that answers requests, a second function that does the long work, a DynamoDB table for what the service knows, and two S3 buckets: one for what it keeps, one for what is on its way in. Nothing of it runs while nobody asks, and nothing has a fixed fee. It is built as the [code service](remote-code-aws.md) is, on the same frame.

<!--renderComp=DiagramText-->
```text
 the portal, a server (a page)                     a script of the deployment
     │ https, Authorization: Bearer {access token}     │ invokes the function
     ▼                                                 │ (the maintenance door)
┌──────────────────┐  the token checked  ┌───────────┐ │
│ API Gateway      │ ──────────────────► │ Cognito   │ │
│ http api         │   (jwt authorizer)  │ user pool │ │
└────────┬─────────┘                     └───────────┘ │
         ▼                                             │
┌──────────────────┐ ◄─────────────────────────────────┘
│ Lambda  --api    │  the user of the    ┌──────────────────────────────┐
│ a request: 29 s  │ ──────────────────► │ user table (_0_auth_cognito) │
└───┬──────────┬───┘  token, its MFA     └──────────────────────────────┘
    │ rows,    │ starts an action (does not wait)
    │ objects  ▼
    │   ┌──────────────────┐
    │   │ Lambda  --worker │  an import, a snapshot, a restore, a removal
    │   │ an action: 900 s │
    │   └───┬──────────────┘
    ▼       ▼
┌──────────────────┐ ┌────────────────────────────┐ ┌──────────────────────────┐
│ DynamoDB --data  │ │ S3 --data                  │ │ S3 --transfer            │
│ every row: the   │ │ the bytes of every file,   │ │ what a page sends before │
│ resources, the   │ │ the zips of snapshots:     │ │ it is taken in: removed  │
│ tree of files    │ │ written by the service only│ │ after a day              │
└──────────────────┘ └────────────────────────────┘ └──────────────────────────┘
                          ▲ read by a signed url        ▲ written by a signed url
                          └────────── a page ───────────┘
```

## The resources

Every name is `{prefix}--{name}` (`@aws_oa/doc/aws_oa.md#sub-project-namespace`), the prefix that of the sub-project (`alice123-2026-doc-page-vault`).

| resource | name | what it is for |
| --- | --- | --- |
| DynamoDB table | `--data` | every row of the service: vaults, roots, snapshots, the files of every root, actions |
| S3 bucket | `--data` | what the vault keeps: the bytes of files, the zips of snapshots. Private; written by the two functions only |
| S3 bucket | `--transfer` | what a page sends before the service takes it in (a file larger than a request, the zip of an import). Private; everything in it is removed after a day |
| Lambda function, its role | `--api`, `--api-role` | answers a request of the contract, at both doors |
| Lambda function, its role | `--worker`, `--worker-role` | carries out one action |
| API Gateway HTTP API | `--api` | the address of the service: CORS, the JWT authorizer, the rate limit |
| groups of the user pool | the roles of its access rules (`doc-page-user`, `doc-page-manage`) | who may use the service |
| S3 bucket, CloudFront distribution | `--site` | the built page of the portal ([below](#the-site-of-the-portal)) |

The user pool and the user table are those of `_0_auth_cognito`, shared by every service of the deployment.

## Who is served

As for the [code service](remote-code-aws.md#who-is-served), by the same code (the frame both services stand on): API Gateway checks the token; the api function reads its access rules (the section `access` of the [shared config](remote-config-aws.md), else those of its own config), checks that a group of the pool among `cognito:groups` of the token is the role of a rule, reads the profile row of the user for this request (disabled, `-8`), and asks MFA where every rule the account satisfies asks it (`mfaSetupRequired`, `mfaSignInRequired`). Everything is keyed by the user id of the user table.

**The default vault** of an account is made by the api function the first time it serves the account, at any door ([the table](#the-table): the row `account`, written in one transaction with the vault and on the condition that there is none yet).

**The maintenance door** is the same function invoked directly, with an event that names the account it acts for ([below](#a-request-an-action-the-maintenance-door)). Who may invoke a function is IAM's to say: the deploy user of the sub-project, and nobody who only has a token. No route of the HTTP API reaches it.

**The key door** is the paths below `/k/` of the HTTP API, routed to the same api function **without the authorizer** (`GET /k/{proxy+}`, `POST /k/{proxy+}`; a route named more exactly wins over `/{proxy+}`): a program sends a [key](../key/doc/README.md) instead of a token, and the function reads it itself. A key is a row of the data table (`u#{userId}` / `key#{keyId}`, the sha256 of its secret, never the secret). The account of a key is its profile row in the user table; the roles it holds **now** are its groups in the user pool (`AdminListGroupsForUser`, kept a minute per execution environment), which the api role is allowed for the pool only. The same access rules then hold, with the MFA of the session that made the key. Every service of the backend has these two routes; the vault service is the one that gives keys (`version.push`).

**The door between subsystems** is the function invoked the same way with another kind of event ([the deployment service on AWS](remote-deploy-aws.md#the-door-between-subsystems)): the routes of an account, without those of the maintenance door. The vault service asks nobody there, and does not know who asks it.

## The table

One table, `pk` + `sk`, both texts, no index.

| pk | sk | the row |
| --- | --- | --- |
| `u#{userId}` | `account` | what the service keeps of the account itself: which vault is its default one (`vaultIdDefault`) |
| `u#{userId}` | `vault#{vaultId}` | a vault: its name, its note, `isDefault` for the default vault of the account |
| `u#{userId}` | `root#{vaultId}#{rootId}` | a root, of the kind `docPage` or `workspace`: name, note, status, `revision`, `fileCount`, `size`, the action at work on it (`actionIdActive`); a doc page its `mountCount` and where it is filed (`state`, `isTrashed`, `stateHistory`, `stateRevision`), a workspace its `mountList` and `mountRevision` |
| `u#{userId}` | `snapshot#{vaultId}#{snapshotId}` | a snapshot: what it remembers of its root, its sizes |
| `u#{userId}` | `version#{vaultId}#{docPageId}#{n, 6 digits}` | a version of a doc page: its note, where it came from, the revision it was frozen at, its sizes and hash. The doc page row keeps `versionLast` and `versionRevision` |
| `u#{userId}` | `key#{keyId}` | a key of the account: its grants, the sha256 of its secret, when it ends and was last used |
| `u#{userId}` | `template#{templateId}` | a template of the account: its kind, what it was frozen of, its versions (`versionHead`, `versionNext`, `versionList` with the check of each), who may use it (`use`, `useHistory`), the action at work on it |
| `t#catalogue` | `{templateId}` | a pointer to a template offered to other accounts: `ownerId` |
| `f#{userId}#{vaultId}#{rootId}` | `{path}` | a file: its size, its hash, the id of its bytes (`dataId`), its content type, the revision that wrote it |
| `a#{userId}` | `{actionId}` padded | an action: its kind, state, target, result, log |

- **What an account holds is one query** (`u#{userId}`): the overview reads its vaults, roots, snapshots and templates at once, and never a file.
- **The catalogue is the one partition that is no account's.** A template offered to others is found there by every account; the row holds nothing of the template but whose it is, so the template is read where it is kept and nothing is written twice. The pointer is written and removed in one transaction with the audience of the template. A root made of a template says so in its own row (`from`): the instances of an account are counted from the roots its one query answers, and no row is kept per instance.
- **The default vault is made once.** The row `account` is written on the condition that there is none, in one transaction with the vault it names (a new one, or the oldest the account holds already, marked `isDefault`): two first requests of an account at the same moment make one default vault, and the one that lost reads what the other wrote. The row is read at every request of an account (one consistent read), never cached, so an account removed whole at the maintenance door and served again starts anew.
- **The files of a root are a partition of their own, sorted by path.** So a folder is a range of it (`begins_with(sk, "guide/")`), the whole tree is one query, and a root with many files slows nothing else. **The path of a file is in the table only**: a move writes rows and leaves the bucket alone.
- **A doc page and a workspace share the key `root#`**, so their ids are one space within a vault (a row is made on the condition that the key is free), and a file route finds its root by one id.
- **Ids** are `ms_48` ids (`@aws_oa/aws_utils/id_util.py`): they carry their time. The `dataId` of the bytes of a file is a random id.

### A change of files is one transaction

<!--renderComp=DiagramText-->
```text
POST /file/change { changeList }
  1. what the writes bring is put into the data bucket, each under a new dataId
     (nothing names it yet)
  2. the root row is read: its revision R; busy, being removed, or a doc page
     that is archived or trashed -> -2
  3. the change is planned on the rows as they are: which rows are put, which
     removed; a hashBase that no longer holds, a path that would be a file and
     a folder, a limit -> refused, and the bytes of step 1 are taken back
  4. ONE transaction: the rows of the files (put, delete)
       + the root row: revision + 1, fileCount and size by what changed,
         on the condition  revision = R, actionIdActive = "", status = ready
         (and state = active, for a doc page)
  5. the condition did not hold (another change was written meanwhile):
     back to 2, a few times, then -2
  6. the bytes no row names any more are removed
```

- **The revision of the root is the lock.** Every change of a root goes through its row, so a plan is valid exactly when the revision is still the one it read. No file needs a condition of its own, and what a plan checked (no file above a path, no folder at it) still holds when it is written.
- **A change list is at most 100 writes** (a transaction of DynamoDB): the rows of the files it touches, two for a file moved, and the row of the root. Hence `changeFileCountMax` (40). A larger change is an import.
- **The counters of a root are written with its files**, so `fileCount` and `size` are right without counting, and a limit holds.
- **A write that dies between two steps leaves bytes no row names, never a row without its bytes** (the bytes come first, and go last). The maintenance door finds and removes them (`maintain/root/check`, `repair`).

### What holds what, in rows

- **A mount is counted on the doc page**: `workspace/mount/set` writes the `mountList` of the workspace and `mountCount ± 1` of every doc page that comes or goes, in one transaction, each doc page on the condition that it is there and a doc page, and one that comes also that it is not being removed and not in the trash (`isTrashed = false`). `doc-page/delete` is written on the condition `mountCount = 0`. So a mounted doc page is never removed meanwhile. One doc page mounted by several workspaces is one row counted several times: each workspace keeps its own `mountList`, and a workspace that goes takes one from the count.
- **Where a doc page is filed is written on conditions**: `doc-page/state/set` writes `state`, `isTrashed` and `stateHistory` (the list, with one more entry, the latest 50 kept) in one write of the root row, on the condition that the root is free (`actionIdActive = ""`, `status = ready`), that `stateRevision` is the one read (raised by one in the same write, so of two changes at once the later is refused and no entry of the history is lost), and for the trash that `mountCount = 0`. The two conditions meet: a mount asks `isTrashed = false`, the trash asks `mountCount = 0`, so a doc page is never mounted and trashed at once.
- **`isTrashed` says again what `state` says**, because a condition of the table says what an attribute is, never what it is not: a mount is refused in the trash only, and "`state` is not `trashed`" cannot be asked.
- **The files of a doc page filed away stay as they are**: a change of files, and the action row of an import or a restore, are written on the condition `state = active`. A root without a state (a workspace) is asked no such thing.
- **A template being frozen is held as a root is**: the action row is written with `actionIdActive` of the template row. The roots it reads are not held: each is read at one revision, and read again when its revision moved meanwhile.
- **An instance is held from its first row.** `template/instantiate` writes the main root, then the action row with `actionIdActive` of that root; the worker writes every other root with `actionIdActive` set from the start, fills each (the rows of a root it holds, without conditions), and frees them in the one transaction that writes the mounts (`mountList` of the workspace, `mountCount + 1` of each doc page) and what the instance was given (`from.storageList`). An instance that fails is removed row by row and prefix by prefix.
- **An action holds its root**: the action row is written with `actionIdActive` of the root in one transaction, on the condition that the root was free; a removal sets `status: removing` in the same write. A change of files is conditional on `actionIdActive = ""`, so nothing is written under an action, and the worker writes the rows of a root it holds without conditions.

## The buckets

**Two buckets, by who writes them.** The data bucket is written by the functions only: nothing a browser sends lands in it unchecked. The transfer bucket is where a browser writes, through a signed url; the service reads what was sent (its size, its hash), copies it into the data bucket, and removes it.

```text
the data bucket ({prefix}--data)
{userId}/vault/{vaultId}/doc-page/{docPageId}/file/{dataId}      the bytes of one file of a doc page
{userId}/vault/{vaultId}/workspace/{workspaceId}/file/{dataId}   the bytes of one file of a workspace
{userId}/vault/{vaultId}/snapshot/{snapshotId}/tree.zip          the zip of a snapshot: every file at its path
{userId}/vault/{vaultId}/snapshot/{snapshotId}/file-list.json    their list (path, size, hash)
{userId}/vault/{vaultId}/doc-page/{docPageId}/version/{n}/tree.zip        a version of a doc page: its files at
{userId}/vault/{vaultId}/doc-page/{docPageId}/version/{n}/file-list.json  their paths, and their list
{userId}/template/{templateId}/version/{n}/root/{index}/tree.zip one root of one version of a template:
                                                                 every file at its path (index 0: the main root)

the transfer bucket ({prefix}--transfer)
{userId}/upload/{uploadId}                                       what a page sent, until it is taken in
```

- **The user id first, then the vault, then one prefix per kind of resource, then the id.** A kind never shares a prefix with another one; what a vault holds is one prefix, and what a doc page holds is one prefix, removed whole with it.
- **No key holds a name or a path.** A doc page, a workspace and a file are found by ids; their names and paths are rows. So a rename and a move cost no object, and a path in any language is no concern of the bucket.
- **The bytes of a file are written once.** New content is a new `dataId`; the row then names it, and the object it named before is removed. A row never names bytes that are half written.
- **A template stands beside the vaults of its owner**, below a prefix of its own kind: the vault its source lay in may be removed. A root of a version is named by its place in the version, never by its alias. The worker that makes an instance reads these objects of the OWNER of the template and writes rows and objects of the account that asked: the one place the service reads across accounts, and only what a template holds.
- **A snapshot is the form of a commit of the code service** (`tree.zip`, `file-list.json`): one zip of files at their paths, which a desk opens and `file/import` takes.
- **A version lies below its doc page**, in the same form as a snapshot: it is the doc page's own, removed with it (a snapshot is the vault's, and outlives its root). It is never rewritten: a version is a new number.
- **An upload has no row.** Its key is made of the user id and the `uploadId` the service answered, so an account names only its own; the signed url takes exactly the size and the type asked for; the lifecycle of the bucket removes what nobody took in.

| bucket | lifecycle | CORS (any origin, by a signed url) |
| --- | --- | --- |
| `--data` | an upload in parts left unfinished is removed after a day | `GET`: a page reads a file larger than travels inline |
| `--transfer` | every object is removed after `transfer_expire_day` (1) | `PUT`: a page sends an upload; `GET` |

## A request, an action, the maintenance door

Both functions run **the same code** (`backend/` of the sub-project) behind **one door** (`@aws_oa/aws_utils/lambda_door_util.py`), which tells three kinds of events apart:

<!--renderComp=DiagramText-->
```text
the api function
  an event of API Gateway        -> VaultService.request(method, path, args, claims)
       a read, a change of files      rows and objects, within the request
       long work                      an action row (queued), its root held
                                      -> the worker function invoked WITHOUT
                                         waiting -> the request answers
  { kind: "maintain", userId,    -> VaultService.request_as(userId, method, path, …)
    method, path, args }              the same routes as that account, and
                                      /maintain/*; what the service answers is
                                      what the invocation returns
  { kind: "peer", userId,        -> VaultService.request_peer(userId, method, path, …)
    method, path, args }              the door between subsystems: the routes of that
                                      account and no /maintain/*, asked by the
                                      deployment service (its roles may invoke
                                      this function)
the worker function
  { kind: "action", userId,      -> VaultService.action_run()
    actionId }
       queued -> running              once: a second delivery finds it taken
       its work, in /tmp              a zip read or written; the small files of
                                      a root put or read several at once
       done | failed                  its result or why; its root free
```

- **The service knows nothing of AWS.** `vault_service.py` talks to a table and two buckets it is handed (`vault_store.py`: DynamoDB, S3) and to a runner that starts an action. On a desk the same service runs on stand-ins in memory (`vault_store_local.py`, `local_serve.py`).
- **What reads react-doc is one module** (`vault_model.py`): the model of a root, and the files a new doc page starts with. The rest of the service keeps files and knows no convention.
- **The worker's limits are the limits of an action**: 15 minutes, and a work folder (`/tmp`) that holds the zip of a root. It puts and reads the small files of a root in windows of several at once, and a large one through a file of its work folder.

## What AWS answers itself

As for the code service ([what AWS answers itself](remote-code-aws.md#what-aws-answers-itself)): no token or a foreign one is `401` of API Gateway (read as `-7`), the rate limit `429` (`-10`), a function that did not answer in 30 s `503` (`-1`). A request larger than a function takes (6 MB) never reaches the service and is `413` (`-10`): a file past `fileInlineMax` is sent as an upload, and a change list that brings many files inline is sent in parts.

## The site of the portal

As for the code service ([the site of the portal](remote-code-aws.md#the-site-of-the-portal)): a doc page of react-doc made for the deployment (an auth provider object naming the user pool, a vault service object naming the api, the portal Vault as what the address opens), built as one html file, kept gzipped in a private bucket, served by a CloudFront distribution. Both sites are made by the same scripts.

## Where the code is

```text
@aws_oa/_doc_page_vault/
  backend/lambda_function.py   how the service is made of what aws gives it
  backend/vault_service.py     every route; what the worker does
  backend/vault_tree.py        what a path, a folder, a change list and a zip of files are
  backend/vault_model.py       what a root holds by the folder convention of react-doc
  backend/vault_store.py       the table and the buckets on AWS
  ensure_architect.py          the resources above, ensured
  ensure_frontend.py           the site of the portal
  vault_maintain.py            the maintenance door, from a desk
  doc_page_vault_impl.md         the scripts, the config, the iam policy, the tests
@aws_oa/aws_utils/
  remote_service_util.py       the frame of a service of the remote backend: routes, who is
                               served, the two doors, actions (shared with the code service)
  lambda_door_util.py          its door in lambda
```
