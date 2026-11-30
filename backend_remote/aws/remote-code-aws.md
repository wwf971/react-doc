<!-- The design of the code service on AWS: which resources hold what, the rows of its table, the keys of its bucket, how a request and an action run. Parent document: @react-doc/backend_remote/README.md. What the service is and answers: @react-doc/backend_remote/code/doc/README.md and remote-code-contract.md. Its code and scripts: @aws_oa/_doc_page_code (doc_page_code_impl.md there says how to deploy and test it). -->

# The Code Service on AWS

The backend of the [code service](../code/doc/README.md) on AWS: an HTTP API in front of one function that answers requests, a second function that does the long work, a DynamoDB table for what the service knows, and an S3 bucket for the zips. Nothing of it runs while nobody asks, and nothing has a fixed fee.

<!--renderComp=DiagramText-->
```text
 the portal (a page)
     │ https, Authorization: Bearer {access token}
     ▼
┌──────────────────┐  the token checked   ┌───────────────────────────────┐
│ API Gateway      │ ───────────────────► │ Cognito user pool             │
│ http api         │   (jwt authorizer)   │ (_0_auth_cognito)             │
└────────┬─────────┘                      └───────────────────────────────┘
         ▼
┌──────────────────┐  the user of the     ┌───────────────────────────────┐
│ Lambda  --api    │ ───────────────────► │ user table (_0_auth_cognito)  │
│ a request: 29 s  │   token, its MFA     └───────────────────────────────┘
└───┬──────────┬───┘
    │ rows     │ starts an action (does not wait)
    │          ▼
    │   ┌──────────────────┐   fetches    ┌───────────────────────────────┐
    │   │ Lambda  --worker │ ───────────► │ the host of a repository      │
    │   │ an action: 900 s │    https     │ (github.com)                  │
    │   └───┬──────────┬───┘              └───────────────────────────────┘
    ▼       ▼          ▼
┌──────────────────┐ ┌──────────────────────────────────────────────────┐
│ DynamoDB --data  │ │ S3 --data: the zips of repositories and commits, │
│ every row        │ │ the results of parses, the revisions of libraries│
└──────────────────┘ └──────────────────────────────────────────────────┘
```

## The resources

Every name is `{prefix}--{name}` (`@aws_oa/doc/aws_oa.md#sub-project-namespace`), the prefix that of the sub-project (`alice123-2026-doc-page-code`).

| resource | name | what it is for |
| --- | --- | --- |
| DynamoDB table | `--data` | every row of the service: repositories, commits, parses, libraries, actions |
| S3 bucket | `--data` | the zips and results, private |
| Lambda function, its role | `--api`, `--api-role` | answers a request of the contract |
| Lambda function, its role | `--worker`, `--worker-role` | carries out one action |
| API Gateway HTTP API | `--api` | the address of the service: CORS, the JWT authorizer, the rate limit |
| groups of the user pool | the roles of its access rules (`doc-page-manage`) | who may use the service |
| S3 bucket, CloudFront distribution | `--site` | the built page of the portal ([below](#the-site-of-the-portal)) |

The user pool and the user table are those of `_0_auth_cognito`, shared by every service of the deployment.

## Who is served

The [access rule of the contract](../code/doc/remote-code-contract.md#who-is-served), on AWS:

<!--renderComp=DiagramText-->
```text
API Gateway          the token is an access token of the user pool, of one of
                     its app clients, not expired            else 401 (its own)
the api function     the rules of the level (use): the section access of the
                     shared config, read from its table and kept a minute;
                     else the rules of the service's own config
                     a role: a group of the pool among cognito:groups of the
                     token is the role of a rule             else -8 roleRequired
                     the user: token subject -> user id (user table); its
                     profile row read for THIS request
                       disabled                              -8 accountDisabled
                     every rule its roles satisfy asks MFA:
                       no authenticator app on               -8 mfaSetupRequired
                       the session older than the app, or
                       of the app client of another
                       identity provider                     -7 mfaSignInRequired
```

- **The rules are read while the service runs** ([the shared config on AWS](remote-config-aws.md)): the function finds the table by its environment (`TABLE_CONFIG`), reads one row, and keeps it for a minute per execution environment. A deployment without the table, or whose section does not name the service, holds the rules of the service's own config (`access` of its `config.yaml`). All of it is the frame's (`remote_service_util.RemoteService.access_get`, the rules themselves `access_rule_util.py`), so every service does it alike.
- **A role is a group of the user pool.** An account admin gives it in the account console, an account that registered is given the ones the deployment names; a token carries the groups its account had when it was made.
- **MFA is asked by the service, where a rule asks it.** The pool asks MFA of nobody by itself (`OPTIONAL`), and asks the code at every sign-in of an account whose authenticator app is on. So "the session signed in after the app was turned on" means "it passed MFA". The user table says when the app was seen on (`mfa_enabled_time`, kept by the account service), the token when the session signed in (`auth_time`). This is the rule every service applies to an account an admin requires MFA of ([the auth contract](../../package/aws-utils/doc/auth-contract.md#an-account-that-must-use-mfa)), applied here to an account served by a rule that asks it (`user_identity_util.mfa_refusal_get(..., is_required_by_service=True)`).
- **A session another identity provider signed in never passed it.** A token says the app client it was issued to; the client people sign in through Google with signs in no other way (`_0_auth_cognito`), so its tokens are known for what they are (`claims_is_federated`, the list `auth.clientIdFederatedList` of the service's config).
- **Everything is keyed by the user id** of the user table, never by what Cognito calls the person. No route takes a user id, so nothing of another account is reached.

## The table

One table, `pk` + `sk`, both texts, no index. Everything of one account is below its user id, so "what the account holds" is one query.

| pk | sk | the row |
| --- | --- | --- |
| `u#{userId}` | `repo#{repoId}` | a repository: its url, its state, its zip (`zipId`, size, time), its refs and latest commits, the action at work on it |
| `u#{userId}` | `commit#{commitId}` | a commit: what git says of it, its size, where it came from |
| `u#{userId}` | `sha#{sha}` | which commit of the account holds a sha: written with the commit in one transaction, on the condition that it is not there (one commit per sha) |
| `u#{userId}` | `parse#{parseId}` | a parse: its commit, the parser version, the counts by kind |
| `u#{userId}` | `library#{libraryId}` | a library: its imports, its revision, its counts, whether it is exposed (`isExposed`) and shared with other accounts (`isShared`) |
| `a#{userId}` | `{actionId}` padded | an action: its kind, state, target, result, log |

- **Ids** are `ms_48` ids (`@aws_oa/aws_utils/id_util.py`): they carry their time, so the rows of a kind are in the order they were made. An action id is padded in its sort key, so the order holds whatever its length.
- **The actions have a partition of their own**, so the overview of an account is not slowed by its history. An account keeps its latest ended actions; older ones are dropped when a new one is made.
- **A write that must hold together is one transaction with its conditions**: a commit with its sha row; an action with its repository marked busy (on the condition that it was free); a revision of a library (on the condition that the revision is still the one read); an action taken by a worker (on the condition that it is still queued).

## The bucket

The user id first, then one prefix per kind of resource, then the id. A kind never shares a prefix with another one.

```text
{userId}/git-repo/{repoId}/{zipId}.zip        the zip of a repository: what a .git folder holds
{userId}/commit/{commitId}/tree.zip           the files of a commit, each at its path
{userId}/commit/{commitId}/file-list.json     their list (path, size, kind): what a folder is listed from
{userId}/parse/{parseId}/result.json          the result of a parse: its entries, its problems
{userId}/library/{libraryId}/{revision}.json  a revision of a library, as resolved
```

- **A fetch writes the new zip under a new `zipId`**, points the row at it, then removes the old one: the row never names a zip that is half written.
- **Nothing is rewritten** but the zip of a repository: a commit, a parse and a revision are written once.
- **A zip is downloaded by a signed url** the api function answers (valid for `url_expire_sec`), with a file name; the bucket is private and has no CORS.
- **The api function keeps what it read of a result or a file list** for the next request of the same execution environment: they never change.

## A request and an action

Both functions run **the same code** (`backend/` of the sub-project); what differs is how they are called and how long they may run.

<!--renderComp=DiagramText-->
```text
the api function (lambda_function.py: the door)
  an event of API Gateway -> CodeService.request(method, path, args, claims)
       a read, a quick write        rows and objects, within the request
       long work                    an action row (queued), its repository
                                    marked busy -> the worker function invoked
                                    WITHOUT waiting -> the request answers
  { kind: "peer", userId, … }  -> CodeService.request_peer(…): the door between subsystems.
                                    the deployment service reads the exposed libraries here,
                                    as the account it works for (its roles may invoke this
                                    function); the code service does not know who asks
the worker function (the same door)
  { kind: "action", userId, actionId } -> CodeService.action_run()
       queued -> running            once: a second delivery finds it taken
       its work, in /tmp            clone, zip, unzip, read the tree, parse
       done | failed                its result or why; its repository free
```

- **The service knows nothing of AWS.** `code_service.py` talks to a table and a bucket it is handed (`code_store.py`: DynamoDB, S3) and to a runner that starts an action (`WorkerRunner`: an asynchronous invocation). On a desk the same service runs on stand-ins in memory, its actions in threads (`code_store_local.py`, `local_serve.py`).
- **What it shares with the vault service is written once**: how a request finds its route and its account, who is served, and the actions are the frame both services are classes below (`@aws_oa/aws_utils/remote_service_util.py`); the door of the two functions is one module too (`lambda_door_util.py`).
- **An action is carried out once.** The worker function is set to no retry and a short event age: lambda does not start a failed action again, and a start that waited a minute is dropped. An action whose worker never came, or died, is ended as failed by the next read, once it is older than a worker lives.
- **The worker's limits are the limits of an action**: 15 minutes, and a work folder (`/tmp`) of the size its config gives, which must hold a repository unzipped beside its zip.

## Git without git

A lambda has no git program. The service uses **dulwich**, git written in Python (`code_git.py`): it clones a repository over https into a folder as a bare repository, reads refs and commits from it, and reads the tree of a commit to write its zip. The same code runs on a desk, with no program to install.

- **A fetch is a clone anew**, not an update of the zip it has: simpler, and no slower for repositories of this size.
- **Only hosts of the config are fetched from** (`git.host_allow_list`): a url is typed by a person, and the worker must never reach an address somebody makes up.
- **The packages a function needs beyond its runtime** (dulwich, PyYAML) are installed for the platform of lambda into a folder and zipped into both functions (`dep_build.py`).

## What AWS answers itself

Before the code of the service runs, AWS answers some requests in its own shape; the client reads them by their http status ([the contract](../code/doc/remote-code-contract.md#requests)):

| case | answer | read as |
| --- | --- | --- |
| no token, an expired or foreign one | `401 { "message": "Unauthorized" }` | `-7` |
| the rate limit of the api passed | `429` | `-10` |
| the function did not answer in 30 s | `503` | `-1` |

## The site of the portal

The portal is a doc page of react-doc ([the package `remote-code`](../code/doc/README.md#the-portal-and-the-console)) made for the deployment: an auth provider object naming the user pool, a code service object naming the api, and the portal as what the address opens (`PortalDefault`). It is built as one html file, kept gzipped in a private bucket, and served by a CloudFront distribution.

- **The page holds nothing secret**: a pool id, a client id, addresses. Who may do what is decided by the service at every request, not by who can open the page.
- **The page is made anew for every build** from what the ensure scripts recorded; only the ids of its two objects are kept, so the address of the portal stays what it was.

## Where the code is

```text
@aws_oa/_doc_page_code/
  backend/lambda_function.py   how the service is made of what aws gives it
  backend/code_service.py      every route; what the worker does
  backend/code_git.py          git (dulwich)
  backend/code_parse.py        the parser
  backend/code_store.py        the table and the bucket on AWS
  ensure_architect.py          the resources above, ensured
  ensure_frontend.py           the site of the portal
  doc_page_code_impl.md          the scripts, the config, the iam policy, the tests
@aws_oa/aws_utils/
  remote_service_util.py       the frame of a service of the remote backend: routes, who is
                               served, actions (shared with the vault service)
  lambda_door_util.py          its door in lambda
```
