<!-- The contract of the code service: every request a backend answers, with its shapes and codes. This document is the source of truth; a backend (on AWS: @aws_oa/_doc_page_code) is written to answer it, and the client of the portal (comp-mdx/console/CodeApi.js) to ask it. Parent document: README.md, which says what the resources are. -->

# Contract of the Code Service

A **code service** keeps git repositories, commits, parses and libraries for the accounts that may use it ([what they are](README.md#the-concepts)). This document says how a page, or anything else, talks to one. It names no platform: a backend on any platform answers it.

<!--renderComp=DiagramText-->
```text
a page (or a deployment)                     a code service
  GET  {url}/status              ─────────►  what it is, who may use it       no credential
  GET  {url}/overview            ─────────►  everything the account holds     Authorization:
  POST {url}/repo/add            ─────────►  a write, or the start of         Bearer {token}
  GET  {url}/action/get          ─────────►  an action; how it goes
                                 ◄─────────  { code, message, data }
```

## Requests

- **A request** is `GET {url}{route}?key=value` or `POST {url}{route}` with a json mapping as its body. A route never has a variable part: what it is about is an argument.
- **Every answer** is one json object `{ code, message, data }` and nothing else at its top level. `code` is 0 when done and negative otherwise; `message` and `data` may be left out.
- **Who asks** is said by `Authorization: Bearer {token}`, on every route but `/status`. What a token is belongs to the identity provider the service trusts (`auth` of its status); a service whose status says `auth.kind: "none"` takes requests without one.
- **Which running page asks** may be said by the header its status names (`clientInstanceHeader`, [client instance](../../../main/doc_page_impl_client_instance.md)); the service keeps it as the actor of an action. A page sends it only when the status names it.
- **A page of another origin may ask** (CORS: any origin, `GET`, `POST`, the headers `authorization`, `content-type` and the client instance header; no cookie).
- **Times** in an answer are texts of the project's format, `20261129_04044312+09`. A request names its zone with `timeZone: "+09"` (`+00` when absent). A git commit says its time in the zone of who made it.
- **Ids** are short texts of `0-9a-z`, made by the service. No request names an id for something new.

| code | means | http | `data` |
| --- | --- | --- | --- |
| `0` | done | 200 | what the route answers |
| `-1` | the request is wrong (an argument missing or out of its form) | 400 | |
| `-2` | not now: the thing is busy, held by another one, or changed meanwhile | 409 | what holds it (`actionId`, `parseIdList`, `libraryIdList`, `repoId`, `revision`) |
| `-3` | no such thing, or no such route | 404 | |
| `-7` | not signed in, or a session the service does not serve | 401 | `reason` when there is one |
| `-8` | signed in, and not allowed | 403 | `reason` |
| `-10` | over a limit | 413, 429 | `limit`: the name of the limit |

A failure of the service itself is `-1` with http 500. What a platform answers before the service runs (a gateway refusing a token with 401, a rate limit with 429) has its own shape: a client reads it by its http status, as `-7` and `-10`.

## Who is served

A service of the remote backend is not for every account. Its status says its **access rules**, and every route but `/status` applies them, at every request. This is the rule of every service of the backend; the other contracts refer to it.

<!--renderComp=DiagramText-->
```text
access = { use: [rule], system: [rule] }        rule = { role, isMfaRequired }

a request with a token
  -> the account holds the role of no rule of the level   -8  roleRequired
                                                          (data: role, roleList, level)
  -> the account is disabled                              -8  accountDisabled
  -> every rule its roles satisfy asks MFA, and
       the account has no second factor                   -8  mfaSetupRequired
       the session did not pass it                        -7  mfaSignInRequired
  -> else served, as that account
```

- **A rule** is a role an account holds (`""`: any account), with or without a second factor. An account is served when it satisfies **one** rule of the level: so a rule without MFA serves its role as it is, and a rule with MFA says that this role opens the level only to a session that passed one. The levels are `use` (every route of a service) and `system` (what changes something every account shares, where a service has such things).
- **The rules are the deployment's**, not the contract's: a service answers the ones that hold now, which a deployment sets for all its services in one place ([the shared config of a backend](../../config/doc/README.md#access)), and changes without deploying a service again. A code service is usually served to whoever runs the backend, with MFA.
- **The role** is a name the identity provider keeps for an account ([accounts and roles](../../../main/doc_page_impl_auth.md#accounts-and-roles)). A credential says the roles the account had when it was made: a client refused with `roleRequired` asks for a credential made now, once, before it says so.
- **MFA.** `mfaSetupRequired`: the account has to turn a second factor on. `mfaSignInRequired`: the person has to sign in again, with it; a session another identity provider signed in is answered this way too, since it never passed ours. How a second factor is turned on belongs to the identity provider (for Cognito: [the auth contract](../../../package/aws-utils/doc/auth-contract.md#an-account-that-must-use-mfa)).
- **An account sees its own things only.** No route takes a user id; an id of another account is "no such thing" (`-3`).

## The service

```text
GET /status       { service: "react-doc-code", contractVersion: 1,
                    auth: { kind, … },              who signs people in ("none": nobody)
                    access: { use, system },        the rules above, as they hold now
                    limit: { … },                   see Limits
                    parserVersion,                  the parser a parse is made by now
                    originHostList: [host],         the hosts a repository is fetched from
                    libraryTypeList: [{ id, label }],
                    clientInstanceHeader }
GET /account      { account }
GET /overview     { account, repoList, commitList, parseList, libraryList,
                    actionList,                     the latest actions
                    actionOpenCount }               how many are queued or running

account = { userId, userName, repoCount, commitCount, parseCount, libraryCount, size }
```

`/overview` is everything of the account at once: what a console opens with, and asks again while `actionOpenCount` is above 0.

## Repositories

```text
GET  /repo/list                          { repoList }
GET  /repo/get        ?repoId            { repo }
POST /repo/add        { url, name?, note?, depth? }     { repo, action }   action repoAdd
POST /repo/fetch      { repoId }                        { repo, action }   action repoFetch
POST /repo/meta/set   { repoId, name?, note? }          { repo }
POST /repo/delete     { repoId }                        {}
POST /repo/url        { repoId }                        { url, fileName, size, expireSec }

repo = { repoId, name, note,
         origin: { kind: "gitUrl", url, host, owner, name },
         depth,                               0: the whole history; N: the last N commits of each branch
         status: "adding" | "ready" | "failed", message,
         zip: { size, timeFetched } | null,
         refDefault, headSha,                 its default branch, the commit that branch is at
         refList: [{ name, kind: "branch" | "tag", sha }], refCount,
         commitRecentList: [{ sha, summary, authorName, time, timeZoneMin }],
         isShallow, actionIdActive, timeCreated, timeUpdated }
```

- **`repo/add`** takes the url of a repository as a person pastes it: `https://{host}/{owner}/{name}`, with or without `.git`, a page below it, or the ssh form `git@{host}:{owner}/{name}.git`. It is kept in the one https form. Only a host of `originHostList` is fetched from (`-1` otherwise): the service never reaches an address a person makes up. The repository must be readable without a credential.
- **One repository per url.** A url added already is `-2` with `data.repoId`: a fetch brings that one up to date.
- **The row is there at once** (`adding`), its zip by the action. An add that fails leaves the row `failed` with why; a fetch that fails leaves the zip it had.
- **`repo/fetch`** gets the repository again and replaces the zip. The commits taken out before are untouched.
- **A repository does one thing at a time**: while an action works on it (`actionIdActive`), a fetch, a `commit/extract` and a removal are `-2`.
- **`repo/delete`** removes the row and the zip. No commit is asked.
- **`repo/url`** answers an address the zip is downloaded from, for `expireSec` seconds: a bare repository, what a `.git` folder holds.

## Commits

```text
GET  /commit/list                        { commitList }
GET  /commit/get        ?commitId        { commit }
POST /commit/extract    { repoId, ref? }                { commit, action, isExisting }
POST /commit/meta/set   { commitId, note? }             { commit }
POST /commit/delete     { commitId }                    {}
POST /commit/url        { commitId }                    { url, fileName, size, expireSec }
GET  /commit/file/list  ?commitId&path                  { commitId, path, itemList }

commit = { commitId, sha, treeSha, summary, message, authorName, authorEmail,
           committerName, committerEmail, time, parentShaList,
           fileCount, size, zipSize,          its files unzipped; its zip
           source: { repoId, repoName, url, ref, timeFetched },
           note, timeCreated }
item   = { name, kind: "dir" | "file" | "link" | "submodule", size, fileCount? }
```

- **`commit/extract`** takes a commit out of the zip of a repository. `ref`: a branch, a tag, a sha (whole, or its first 7 characters or more), or nothing for the default branch. It answers an action (`commitExtract`), whose `result` is `{ commitId, sha, isExisting }`.
- **One commit per sha.** A whole sha the account holds already is answered at once (`commit`, `isExisting: true`, no action). An action that finds its commit held ends with that commit.
- **`source` is a memory, not a link**: the repository may be fetched anew or removed, and the commit stays whole.
- **`commit/file/list`** answers the folders and files directly below `path` (`""`: the top), folders first; a folder says how many files lie below it and their size.
- **`commit/delete`** is `-2` with `parseIdList` while a parse reads the commit.
- **The zip** holds every file at its path. A link keeps its target as its content and its mode; a submodule has no content in the repository and is only listed.

## Parses

```text
GET  /parse/list        ?commitId?       { parseList }
GET  /parse/get         ?parseId         { parse, problemList: [{ path, message }] }
POST /parse/run         { commitId }                    { action }         action commitParse
POST /parse/delete      { parseId }                     {}
GET  /parse/entry/list  ?parseId&kind?&isDeclaredIncluded?   { parseId, kind, entryList }

parse = { parseId, commitId, commitSha, parserVersion,
          countByKind: { package, doc-page, comp-mdx, type, auth-kind,
                         asset-storage-type, service-template },
          problemCount, resultSize, timeCreated }
entry = { entryId, kind, name, label, description,
          owner: { kind: "main" | "package" | "docPage", name, path },
          path,                                where in the commit it is declared
          data: { … } }                        by kind: remote-code-parse.md
```

- **`parse/run`** makes a new parse of the commit, each time: a parse is never rewritten. Its action's `result` is `{ parseId, countByKind, problemCount }`.
- **`parse/entry/list`** answers the entries of one kind, or all. The declaration as written (`data.declared`, the yaml of a type) is left out unless `isDeclaredIncluded=true`.
- **`parse/delete`** is `-2` with `libraryIdList` while a library imports the parse.

## Libraries

```text
GET  /library/list                       { libraryList }
GET  /library/get         ?libraryId&revision?&isDeclaredIncluded?
                                         { library, revision, importList, entryList, overrideList }
POST /library/create      { libraryType, name?, note? }           { library }
POST /library/meta/set    { libraryId, name?, note?, isExposed?, isShared? }   { library }
POST /library/import/set  { libraryId, importList, revisionBase? }   as library/get
POST /library/delete      { libraryId }                           {}

library  = { libraryId, name, note, libraryType, resolveMode: "name",
             importList: [import], revision, entryCount, overrideCount,
             isExposed,                   read by the deployments of the account
             isShared,                    and by those of other accounts (exposed for deployment)
             timeCreated, timeUpdated }
import   = { parseId,
             ownerNameList?: [name],      only the entries of these owners
             nameList?: [name] }          only the entries of these names
resolved import = import & { commitId, commitSha, parserVersion, entryCount }
resolved entry  = entry & { parseId, commitId, commitSha, importIndex }
override = { name, importIndex, parseId, importIndexBefore, parseIdBefore }
```

- **`library/create`** makes an empty library at once. `libraryType` is one of `libraryTypeList` of the status; without a name it gets the next free one (`Components`, `Components 2`).
- **`library/import/set`** gives the imports in their order. The library is resolved anew ([resolving by name](README.md#libraries)) and becomes its next revision. `revisionBase`: the revision the caller changed; another one meanwhile is `-2`.
- **Every revision is kept as it was resolved.** `library/get` answers the latest, or the one asked for (`-3` for one it has not).
- **`overrideList`** says which entries took the place of an earlier import, so nothing is replaced unseen.

## Actions

```text
GET  /action/list   ?limit?              { actionList, actionCount }      the latest first
GET  /action/get    ?actionId            { action }
POST /action/clear  {}                   { removedCount }

action = { actionId, kind: "repoAdd" | "repoFetch" | "commitExtract" | "commitParse",
           status: "queued" | "running" | "done" | "failed",
           label, param, target: { kind: "repo" | "commit", id },
           result, message,                    how it ended
           logList: [{ time, text }],
           actor: { userId, clientInstanceId },
           timeCreated, timeStarted, timeEnded, durationMs }
```

<!--renderComp=DiagramText-->
```text
a write that starts an action answers at once
  queued ──► running ──► done      result says what it made
                    └──► failed    message says why
an action left open longer than a worker lives is failed by the service
```

- **An action is carried out once.** One that failed is not tried again by itself: the person starts another.
- **Its log is read while it runs**: `action/get` answers what was logged so far.
- **An account keeps its latest ended actions** (`actionKeepMax`); `action/clear` removes the ended ones at once. What an action made stays.

## Exposed for deployment

What a deployment reads of the code service: the libraries marked as exposed, and the files their entries are of.

```text
GET  /expose/library/list  ?forUserId?                  { libraryList }
GET  /expose/library/get   ?libraryId&revision?&forUserId?      as library/get, with the declarations
POST /expose/commit/url    { libraryId, revision?, commitId, forUserId? }   { url, fileName, size, expireSec }
```

- **Only an exposed library is answered**; another one is `-3`.
- **For whom.** `forUserId` says the account a deployment is of, when it is another one than the account that holds the library: the deployment of an instance of a [template](../../template/doc/README.md), built under an environment its owner offers. Then only a library that is **shared** as well (`isShared`) is answered, and another one is `-3`. Whose code another account is built with is said here, by the library, and by nobody else. Sharing is set by `library/meta/set`; a library that is shared and not exposed is read by nobody.
- **A deployment names the revision it took**, so what it was built from stays what it was while the library goes on changing.
- **`expose/commit/url`** answers where the zip of a commit is fetched from, for a commit that revision imports: an entry says its `commitId` and its `path` in it.
- These routes are served by the same rule as every route.

## Limits

`limit` of the status, each a number. A request past a count is `-10` with `data.limit` naming it. A size is known only once the work is done: an action that finds a repository or a commit larger than it may be ends as failed, and says so.

| limit | of |
| --- | --- |
| `repoCountMax`, `repoSizeMax` | the repositories of one account; the zip of one |
| `commitCountMax`, `commitSizeMax`, `commitFileCountMax` | the commits of one account; the files of one, unzipped; how many |
| `parseCountMax` | the parses of one account |
| `libraryCountMax`, `libraryImportCountMax` | the libraries of one account; the imports of one |
| `actionOpenCountMax`, `actionKeepMax` | the actions open at once; the ended ones kept |
