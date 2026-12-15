<!-- The contract of the storage type aws-utils.remote: what a storage point of this type declares, every request the page sends to the storage service, and what the session must meet where the data is of an app of the deployment. This document is the source of truth; the AWS backend (aws_oa `_doc_page_storage`) is written to answer it. Parent document: README.md. The layer it plugs into: @react-doc/main/doc_page_impl_asset_storage.md. -->

# Storage Contract of `aws-utils.remote`

A storage point of the type `aws-utils.remote` keeps partitions of frontend objects at a **storage service** on AWS. The page talks to the service directly from the browser, over https with CORS, so it works the same on the development server and on a statically hosted page. This document fixes what the two sides promise each other. The page side is `storage/` of this package; the service is the sub-project `_doc_page_storage` of the repository `aws_oa`, which is implemented against this document and never the other way round.

```text
the page (browser)                                         the storage service (AWS)
  storage point "cloud"          https + CORS                API Gateway (http api, jwt authorizer)
    type   aws-utils.remote   ─────────────────────────►       │
    url    https://….amazonaws.com      Authorization:         ▼
    space  cloud                         Bearer {token}      Lambda: the routes of this document
    auth   frontend:{id} ──► an auth provider                  │               │
                             (auth-contract.md)                ▼               ▼
                                                             DynamoDB        S3
                                                             spaces, partitions,  the bytes of
                                                             items, records       large versions
```

## The concepts

- **The service** is one deployment, reached by one url. It serves many accounts.
- **An account** is the person a token stands for. The service knows a person by its own **user id** (the user table of the auth backend), never by the id an identity provider gave, so a person keeps the data when another identity is linked later.
- **A space** is the area of one storage point at the service: everything a point reads or writes lies in its space. A space belongs to one account and is named by a **key** unique in that account; the key is the id of the storage point unless the point says another one. So the same point declared on two machines by the same person reaches the same data, and two points never see each other's.
- **A partition** is a partition of a frontend object held in a space, identified by its object and its name: `{ ownerRef, partition }` (with `ownerTypeId`, the type of the object, said for people). It holds items and the records of the object about them.
- **An item** is an asset item as the asset store knows it (`@react-doc/main/doc_page_impl_asset.md#stores-items-versions`): metadata, versions, a head, locks, events. The service applies the same rules as the local store, so an item behaves the same wherever it is held.
- **A record** is one line of the item list of the object: `{ key, kind, itemId, name?, pathList? }`. A remote partition has no `item-list.yaml`; its records are kept at the service and travel with it.
- **The revision** of a partition is a number that grows by one with every write into the partition. It is how the page knows whether its cached copy is still the truth.

## What a storage point declares

```yaml
# asset-storage.yaml of a workspace or a doc page
storagePointList:
  - id: cloud
    type: aws-utils.remote
    label: Cloud
    config:
      url: https://abc123.execute-api.us-east-1.amazonaws.com   # the service
      space: cloud                 # optional: the key of its space; absent, the id of the point
      cacheMode: readThrough       # readThrough | pinned | none (the cache is the page's: see the storage layer)
    auth:
      provider: frontend:w6abcdefghi   # the auth provider whose session signs the requests (auth-contract.md)
```

| key | meaning | default |
| --- | --- | --- |
| `config.url` | the base url of the service, without a trailing `/` | required |
| `config.space` | the key of the space of this point: lower case letters, digits, `.`, `_`, `-`, at most 64 | the id of the point |
| `config.cacheMode`, `config.isRefreshedOnFocus`, `config.refreshIntervalSec` | how the page caches and refreshes: keys of the type `remote`, not sent to the service | `readThrough`, `false`, `0` |
| `config.isNotifyEnabled` | turns on the api set `notify`: the page keeps a channel to the service and hears of the changes made elsewhere ([Notifications](#notifications)), where the service offers it | `false` |
| `auth.provider` | the reference of an auth provider object | required |

Nothing secret is written in the file: the url and the reference are public, and what proves the person is the session of the auth provider.

## Requests

- **Where.** `{config.url}{route}`. Reads are `GET` with the arguments as a query string, writes are `POST` with a json body.
- **Who.** `Authorization: Bearer {access token}`, the access token of the session of the auth provider. Only `GET /status` is answered without it. A page opened by an account link has no such token, and asks at the link door instead ([A request of an account link](#a-request-of-an-account-link)).
- **From where.** `X-Client-Instance-Id: {id}`, the id of the [client instance](../../../main/doc_page_impl_client_instance.md) sending (a tab, an app): the service writes it into the actor of every change the request makes ([Notifications](#notifications)). Absent, the actor has `clientInstanceId: ''`; out of its grammar (`[0-9a-z]{8,64}`), `-1`. The service says it takes the header (`clientInstanceHeader` of `/status`), and a page sends it only then.
- **Which space.** Every route but `/status`, `/account` and `/space/list` names the space: `space={key}` in the query, or `"space": "{key}"` in the body.
- **Answer.** Always a json object `{ code, message, data }`, as every backend of the asset layer answers: `code` an integer (0 done, negative a failure), `message` a text, `data` whatever the route answers; `message` and `data` may be left out, and no other key stands beside them. It holds for every answer the service itself gives: a success, a refusal, an unknown route, a body that does not parse, a failure nobody foresaw. The http status follows the code, except where the service itself failed.
- **Time zone.** A write may say `timeZone: "+09"`; the times the service writes into the item (events, versions) are then in that zone, else in `+00`. The format is the one of the project: `20261020_18495741+09`.
- **CORS.** The service allows any origin, the methods `GET`, `POST`, `OPTIONS` and the headers `authorization`, `content-type`, `x-client-instance-id`. It sets no cookie.

| code | http | means |
| --- | --- | --- |
| `0` | 200 | done |
| `-1` | 400 | a bad request: a missing argument, a value out of its grammar, a rule of the store broken (a locked item, the head deleted) |
| `-2` | 409 | the data changed since the caller read it (`hashBase` does not match) |
| `-1` | 500, 503 | the service itself failed, whatever was asked. `503`: a write that could not get past the writes of others; sending it again is right |
| `-3` | 404 | no such space, partition, item, version or record; no such route, or a route asked with the other method |
| `-7` | 401 | no token, or one the service does not accept; `data.reason: mfaSignInRequired` for a session of an account that must use MFA and began before it could ([the auth contract](auth-contract.md#an-account-that-must-use-mfa)); `wayNotAllowed`, `mfaStepUpRequired`, `mfaSignInRequired` for a session that does not meet what the app of the data asks ([What an app asks](#what-an-app-asks)) |
| `-8` | 403 | the token is good, and the account may not do this: it is disabled, it lacks the group the service asks for, or the space is not its own. `data.reason` says which: `accountDisabled`, `groupRequired`, `mfaSetupRequired` (the account must use MFA and has no authenticator app on; or the app of the data asks a second factor, and the account has none the session could pass), `spaceForbidden` (kept for shared spaces: never answered while a space belongs to one account) |
| `-10` | 413 | over a limit of the service; `data.limit` names it: a key of `limit` of `/status`, or `answerSizeMax` for an answer too large to send |

The codes `-4`, `-5` and `-6` of the asset layer are the page's own and are never answered by the service; `-9` is what the page says when the service cannot be reached.

**What AWS answers itself.** A few answers are given before the code of the service runs, in AWS's own shape and not ours. The page driver turns each into the shape above by its http status, so nothing above the driver ever sees another shape:

| http | body | when | read as |
| --- | --- | --- | --- |
| 401 | `{ "message": "Unauthorized" }` | no token, or one the authorizer refuses | `-7` |
| 429 | `{ "message": "Too Many Requests" }` | the request rate of the api is passed | `-10` |
| 413 | `{ "message": "Request Entity Too Large" }` | a body larger than a request may be: larger data goes by an upload | `-10` |
| 404 | `{ "message": "Not Found" }` | a method the api has no route for (anything but `GET`, `POST`, `OPTIONS`) | `-1` |
| 5xx | `{ "message": "Internal Server Error" }` or alike | the function could not be run, or did not answer in time | `-1` |

The signed urls of [large data](#large-data) are S3's own: a `PUT` of another size or type than signed, or an expired url, is refused with `403` and an xml body.

## Who may touch what

```text
a request arrives
  -> API Gateway checks the token: signed by the user pool, not expired, issued to a client the service lists
  -> the service finds the account: token subject -> user id (the user table)
       -> the account is disabled, or lacks the group the service asks for          -> -8
  -> the space: (user id, key) -> the space of that account, and no other
       -> space/ensure and partition/create make a space that does not exist yet;
          every other request into it answers "not found" (-3)
  -> the partition, the item: looked up inside that space only
       -> an id of another space is "not found" (-3), never "forbidden": nothing says it exists
```

So a storage point can only reach the data of its own space, and a person only the spaces of the account they signed in as. Ids of partitions and items are not secrets: knowing one gives nothing without a token of its account. The S3 urls the service hands out for large data ([Large data](#large-data)) are signed for one object and a few minutes.

Sharing a space between accounts is not part of this contract yet ([what is left](README.md#what-is-left-for-later)).

## What an app asks

A deployment may say that some data is an **app's**, and what the app asks of the session that reaches it: that it began a certain way, that it passed a second factor ([apps of the shared config](../../../backend_remote/config/doc/README.md#apps)). At this service data is an app's by what it already is:

- **a space**, by its key (`data.spaceList` of the app): everything in it is the app's;
- **a partition**, by the type of its object (`ownerTypeId` said when it was made, held against `data.typeList`: `cv.jp`, or `cv.*` for every type of the package `cv`), in whatever space it lies.

A request that reaches such data must meet what its app asks (both apps, where the space is of one and the partition of another), after everything above. Else:

| code, `data.reason` | data | the page |
| --- | --- | --- |
| `-7 wayNotAllowed` | `wayList`, `way`, `app` | signs the person in again, a way the app lets in |
| `-7 mfaStepUpRequired` | `factorList`, `way`, `isAuthenticatorSet`, `isAuthenticatorAtSignIn`, `app` | asks a code the session can pass now, and sends the request again ([the auth contract](auth-contract.md#what-an-app-asks)) |
| `-7 mfaSignInRequired` | the same | signs the person in again, with the code of the authenticator app |
| `-8 mfaSetupRequired` | the same | leads the person to set up the authenticator for apps |

**Who is served what:**

| a session that does not meet the app | |
| --- | --- |
| served, as ever | `GET /account`, `/space/list`, `/space/get`, `/partition/list`: what says that a space or a partition exists, its key, its type, its counts and its revision, never what it holds. So a page finds its partition, and learns from the refusal of what reads it that the session must step up |
| refused | every route that names a partition of the app (its index, its items, versions, records, dependencies, groups, its bytes and uploads, its name, its deletion mark, its index made again), and of any partition of a space of the app; `partition/create` of the app's type, or in its space (asked before anything is made); `space/ensure`, `space/meta/set` of a space of the app; `space/delete` of a space holding a partition of the app; an upload in parts of a partition of the app (`target`, `get`, `complete`, `abort`) |
| `POST /item/search` | refused where it looks into a partition of the app: one named by `partitionId`, or, without it, any partition of the space. Never answered with the hits left out, so `total` says nothing of what the app's partitions hold; a page that has not stepped up searches a partition of no app by naming it |
| `GET /data/upload/parted/list` | refused for a space of the app; in another space it answers the uploads of the partitions the session reaches, and leaves out those of a partition of the app |
| `POST /notify/ticket` | refused for a space of the app (named by `space` or in `topicList`). A channel of another space hears the partitions of an app's type in it as `partition/list` says them: which one changed and its revision, never what it holds |

- **The requirement follows the data.** A partition of a `cv.jp` object is asked what `cv` asks in whichever space it lies, through whichever page; data no app names is served as this contract says, and a deployment that names no app serves everything as before.
- **A step-up keeps the session**: the page asks the code, the next request of the same session is served. A session that met the app is served its data until it ends; another session of the account is asked again.
- **A [request of an account link](#a-request-of-an-account-link)** is asked it for the session that issued the link: `-8 linkMfaRequired` (`data.app`) where that session did not meet the app, whatever the link gives. Nobody steps up a link: its owner issues it again, signed in as the app asks.
- **A request another service of the backend makes for the account** (the public links of a canvas of the asset service) is asked it for the session, or the link, that service acts for, by the level it hands over, with the same refusals. One that hands over none reaches no data of an app that asks anything (`-8 levelRequired`).
- **Apps that do not read** in the deployment are a failure of the service (`-1`, http 500) for every route that reaches data: it never guesses what an app asks.

## A request of an account link

A page that was opened by an [account link](../../../backend_remote/account-link/doc/README.md#the-storage-service) asks the same routes at **the link door**: `{config.url}/l{route}`, with `Authorization: Link {token}` in the place of the access token. The service answers it as the account that issued the link, within three limits:

- **One space**: the one whose key is the app of the link. Every route but `/status`, `/account` and `/space/list` names it, and any other, or none, is `-8` with `data.reason: linkNotAllowed`. `/space/list` answers that space alone; `/account` the limits and the usage of the account. A partition, an item or an upload of another space named in it is not found (`-3`), as for a page.
- **Reading, or reading and changing**, as the link gives:

  | a link | routes |
  | --- | --- |
  | that reads | `GET /account`, `/space/list`, `/space/get`, `/partition/list`, `/partition/get`, `/data/upload/parted/get`, `/data/upload/parted/list`; `POST /item/get/list`, `/item/search`, `/notify/ticket` |
  | that also changes | `POST /space/ensure`, `/partition/create`, every write of an item, a version, a dependency, a group or a record, and the uploads (`/data/upload/begin`, `/data/upload/parted/begin`, `target`, `complete`, `abort`) |
  | never | `POST /space/meta/set`, `/space/delete`, `/partition/rename`, `/partition/delete`, `/partition/restore`, `/partition/index/sync` |

  A route of the second row asked with a link that only reads is `-8 linkReadOnly`; one of the third is `-8 linkNotAllowed` for every link.
- **The account as it is now.** A link that is none, revoked or past its end is `-7` (`data.reason`: `linkUnknown`, `linkRevoked`, `linkExpired`), at its very next request: the page ends its session of the link. An account that is disabled, that no longer holds the group the service asks for, or that must use MFA since the link was issued, is `-8` (`accountDisabled`, `groupRequired`, `linkMfaRequired`). A deployment that takes no link answers `-8 linkDoorOff`.
- **What an app asks** of the data a request reaches ([above](#what-an-app-asks)) is asked of the session that issued the link, as it was then: `-8 linkMfaRequired` with `data.app` where it did not meet it. A link issued before links kept the level of their session counts as issued by a session of the password alone, with the authenticator where that session had passed MFA.

What a link changes says the link: the event of the item carries `linkId` beside `userId`, and so does the actor of its notification. A [notification channel](#notifications) opened with a ticket of a link hears the topic of its space and no other (`topicList`, when said, names that topic alone), and takes no `subscribe`. `/item/search` of a link never has the index of an account made: an account without one is answered that nothing is found.

## The routes

### The service and the account

```text
GET  /status          no token      { service: "react-doc-storage", contractVersion: 1,
                                      apiSetList: ["item", "partition", "cache", "auth", "notify"?, "upload"?, "search"?],
                                      itemFeatureList: ["index"?],
                                      auth: { kind: "cognito", region, userPoolId, clientIdList },
                                      clientInstanceHeader: "X-Client-Instance-Id",
                                      limit: { dataInlineMax, dataRowAutoMax, dataSizeMax, itemMetaSizeMax,
                                               requestListMax, spaceCountMax, spaceSizeMax, notifyTopicMax? },
                                      upload?: { partSizeMin, partSizeDefault, partSizeMax, partCountMax, expireDay } }
GET  /account                       { userId, name, groupList, limit, usage: { spaceCount, size } }
```

`/status` lets a page check a url before anyone signs in, and says which user pool the service trusts, so a point whose auth provider is of another pool is reported before a request fails. `itemFeatureList` names the [features of items](#item-features) the deployment serves, and `search` stands in `apiSetList` where it serves the feature `index`. `notify` stands in `apiSetList`, and `notifyTopicMax` in `limit`, only where the deployment has the notification channel ([Notifications](#notifications)); `upload`, with the bounds of its parts in `upload`, only where it takes uploads in parts ([Uploads in parts](#uploads-in-parts)).

| `limit` | what passes it (`-10`) |
| --- | --- |
| `dataInlineMax` | data said inside a request: it goes by an upload instead |
| `dataRowAutoMax` | not a limit: the size up to which the bytes of an item without a preference are kept in the table ([Where the bytes are kept](#where-the-bytes-are-kept)) |
| `dataSizeMax` | the bytes of one version |
| `itemMetaSizeMax` | the metadata of one item: its versions, their metadata, its events |
| `requestListMax` | the requests of one `item/get/list` |
| `spaceCountMax` | the spaces of one account |
| `spaceSizeMax` | the bytes of every version in one space |
| `notifyTopicMax` | the topics one notification channel hears |

### Spaces

```text
GET  /space/list                                   { spaceList: [space] }      the spaces of the account
GET  /space/get      space                         { space }                   -3 when the account has none of that key
POST /space/ensure   { space, label? }             { space, isCreated }        made when missing
POST /space/meta/set { space, label }              { space }
POST /space/delete   { space, isPurged? }          {} | { space }    refused (-1) while it holds partitions
                                                                     (one marked deleted counts), unless isPurged

space = { spaceId, key, label, timeCreated, partitionCount, itemCount, size }
```

`itemCount` and `size`, here and of a partition, count everything held: items marked deleted, and every version of every item.

### Partitions

```text
GET  /partition/list     space                                { partitionList: [partition] }   deleted ones included
GET  /partition/get      space, partitionId, revisionKnown?   { partition, isSame: true }
                                                              | { partition, isSame: false, recordList, itemList }
POST /partition/create   { space, ownerRef, ownerTypeId, partition }   { partition, isCreated }
POST /partition/rename   { space, partitionId, partition }             { partition }
POST /partition/delete   { space, partitionId, isPurged? }             { partition? }
POST /partition/restore  { space, partitionId }                        { partition }

partition = { partitionId, ownerRef, ownerTypeId, partition, revision, isDeleted, itemCount, size,
              timeCreated, timeUpdated }
```

- **`partition/get` is the whole index of a partition**: its records in order, and the metadata of every item (no data of a version). With `revisionKnown` equal to its revision it answers `isSame: true` and nothing else, which is what makes a refresh cheap. The index is one answer, without pages: one too large to send is `-10` with `data.limit: "answerSizeMax"` (in practice a partition with a very long history).
- **`partition/create`** with an identity `{ ownerRef, partition }` the space has already answers that partition and `isCreated: false`; it makes the space when it is missing. This is also how an object **claims** its partition from a point: it asks `partition/list` and finds its own identity.
- **`partition/delete`** marks the partition deleted: it stays at the service with everything in it, is listed with `isDeleted: true`, and comes back with `partition/restore`. While marked it is still read and refuses every write (`-1`); `partition/create` of its identity answers it as it is (`isCreated: false`, `isDeleted: true`), and the page restores it before it writes.
- **`isPurged`** removes the rows and the bytes for good, of a partition or of a whole space. Much data is more than one request removes: the answer then still carries the thing (`{ partition }`, `{ space }`), and the same request is sent again until it answers `{}`. A partition being purged cannot be restored.
- **`partition/rename`, `partition/delete` and `partition/restore` grow the revision**, as every write into the partition does.
- `ownerRef` is a reference of the object registry (`frontend:{id}`); `partition` is a folder name of the frontend object layer (`[A-Za-z0-9][A-Za-z0-9_.-]*`).

### Items

Every route below takes `space` and `partitionId`, and every write answers the `revision` of the partition after it. A write that changes nothing (a lock that is that already, the same place, a record as it is) writes nothing and answers the revision as it was.

```text
POST /item/get/list     { requestList: [{ itemId, versionId }] }     { answerList: [{ code, data: { item, version }, message }] }
POST /item/create       { lang, contentType?, fileExt?, component?, owner?, saveMode?, storagePreference?, feature?, groupPath?, note?,
                          dependencyList?, versionMetadata?, text | dataBase64 | uploadId, record? }
                                                                      { item, version, record?, revision }
POST /item/update       { itemId, hashBase, text | dataBase64 | uploadId, mode?, note?, dependencyList?, versionMetadata? }
                                                                      { item, version, revision }
POST /item/meta/set     { itemId, lang?, contentType?, component?, owner?, saveMode?, storagePreference?, feature? }     { item, revision }
POST /item/move         { itemId, groupPath }                         { item, revision }
POST /item/delete       { itemId, isRecordRemoved? }                  { item, revision }     the deletion mark
POST /item/restore      { itemId }                                    { item, revision }
POST /item/lock/set     { itemId, isLocked }                          { item, revision }
POST /item/remove       { itemId }                                    { revision }           for good, with its record
POST /item/import       { item, versionList: [{ versionId, text | dataBase64 | uploadId, metadata? }], record? }
                                                                      { item, record?, revision }
POST /version/checkout      { itemId, versionId }                     { item, revision }
POST /version/delete        { itemId, versionId }                     { item, revision }
POST /version/lock/set      { itemId, versionId, isLocked }           { item, revision }
POST /version/metadata/set  { itemId, versionId, versionMetadata }    { item, version, revision }
POST /dependency/set        { itemId, versionId, dependencyList }     { item, revision }
POST /dependency/add        { itemId, versionId, dependency }         { item, revision }
POST /dependency/remove     { itemId, versionId, dependency }         { item, revision }
POST /group/move            { groupPathFrom, groupPathTo }            { itemList, revision }
```

```text
item = { itemId, name: "", lang, contentType, fileExt, component?, owner?, saveMode?, feature?, storagePreference, versionIdHead, isDeleted,
         isLocked, timeCreated, groupPath, revision,
         versionList: [{ versionId, versionIdPrevList, time, note, size, hash, isLocked, dependencyList, dataPlace }],
         eventList: [{ eventType, time, versionId?, placeFrom?, placeTo?, userId, linkId? }] }
version = { versionId, size, hash, isText, metadata, text? | dataBase64? | dataUrl? }
```

**The rules of an item are those of the asset store**, and the service enforces them, so they hold whichever client writes:

- **Ids** are ms_48 ids made by the service; `item/create` and `item/import` may bring an `itemId` (and version ids), which must be free in the partition.
- **`item/create` needs `lang`** (`""` is one).
- **The `version` a write answers is without its data**: the caller has the bytes it sent.
- **Save modes.** `item/update` rewrites the head in place or makes a new version, by `mode`, else by the `saveMode` of the item, else in place. A locked head is not rewritten in place (`-1`).
- **`hashBase`** is the hash of the head the caller started from; another hash at the service is `-2`, and nothing is written.
- **Locks.** A locked version is neither rewritten nor deleted; a locked item accepts only its unlocking, so `item/remove` of one is refused too.
- **Deleting.** `item/delete` is a mark; the head is never deleted; `version/delete` relinks the versions made from the deleted one to its predecessors.
- **Events.** Every write appends its event, with the user id of the account, and with `linkId` when the write came by an [account link](#a-request-of-an-account-link). The service keeps the last 200 events of an item. `placeFrom` and `placeTo` of a `move` event are group paths, without the name of the partition.
- **Hash and text.** `hash` is the sha1 of the bytes, in hex. A version is text when its bytes are valid utf-8 without a NUL byte. Text is answered byte for byte: a byte order mark at its start stays in `version.text`.
- **`revision` of an item** is the revision of its partition at the last write that touched the item (its data, its metadata, a version's metadata, its place). The page keeps what it read of an item while this number stands.
- **`versionId: "head"`** in a request means the head of the item, and so does an absent or empty one, except where a version is changed: `version/checkout`, `version/delete` and `version/lock/set` need it said.
- **`groupPath` is the place inside the partition** (`book`, `history/edu`, `''` at its top), without the name of the partition: renaming a partition touches no item. The page shows an item at `{partition}/{groupPath}`.
- **No names.** An item of a remote partition has no name of the store (`name` is always `""`, and a write bringing another is `-1`): what people call it is the `name` of its record.
- **`group/move`** moves every item below a group path, with a `move` event in each; a target that holds items already is refused (`-1`).

**Items and records are written together where the object needs both:**

- `item/create` with `record: { key, kind, name?, pathList? }` makes the item and records it, or does neither. It is the write behind `asset/create` of a frontend object. A key the partition has already is `-1`. The page names the new asset by the `record` answered: a service showing only a part of a partition (one in front of this one) may key it otherwise than asked.
- `item/delete` with `isRecordRemoved: true` takes the record off and marks the item deleted (`asset/remove`).
- `item/import` writes an item **with the history it is given**: its metadata, every version with its id, bytes and metadata, and its record. An item of that id in the partition is replaced, whatever its locks, and keeps its record when the request brings none. It adds no event of its own, and takes the size and the hash of a version from the bytes it is given. It is what moves a partition, or one item, between two storage points ([Moving data between points](#moving-data-between-points)).

**One write is one step, with two exceptions.** A write is done whole or not at all, and grows the revision by one. `group/move` and `record/order/set` over many rows (more than about 60) are done in several such steps: the revision grows by their number, and a request cut in the middle leaves a part done, which asking again finishes.

### Item features

An item may turn on **features**: things it asks of whatever holds it beyond keeping its versions (`@react-doc/main/doc_page_impl_asset.md#item-features`). It says them in `feature`, a mapping of feature id to declaration, and any number of them at once.

```text
feature = { index?: { fieldList: [{ name, type: text | exact, value | from: data | name }] } }
```

- **`feature` is set whole.** `item/create` takes it; `item/meta/set` with `feature` replaces the mapping (a feature left out is turned off, `null` turns every one off), a `metaSet` event. An item answers `feature` only when it turns one on. `item/import` brings it with the item, so a partition moved between points keeps what its items declare.
- **The rules of a declaration are those of the asset store**, and the service enforces them: a feature there is none of, or a declaration that does not read, is `-1`.
- **A service keeps what an item declares, whether it serves the feature or not.** `itemFeatureList` of `/status` says which it serves.

**The feature `index`** (the api set `search`): the item is found by a search of text, by the fields it declares.

| a field | its content |
| --- | --- |
| `value` | given by whoever writes the item: one text (`type: text`), or a value or a list of values (`type: exact`) |
| `from: data` | the text of the head version, as far as the service reads it, followed as the head changes |
| `from: name` | the `name` of the record of the item |

```text
POST /item/search           { space, partitionId?, query?, fieldList?, filter?, isDeletedIncluded?, limit?, offset? }
                                                                      { total, hitList: [hit] }
POST /partition/index/sync  { space, partitionId }                    { count, removedCount }

hit    = { partitionId, itemId, score, matchList: [{ field, start, end }], item, record? }
query  = text | { term: text } | { and: [query] } | { or: [query] } | { not: query }
filter = { groupPath?, lang?, exact?: { name: value } }
```

- **`query`**: a text is found anywhere in a text field, whatever the case of its letters and whether they are full width or plain. Absent: every item the filter leaves.
- **`fieldList`** names the text fields looked in, as the items declare them (`title`, `body`); absent: all of them. **`filter.exact`** names exact fields the same way.
- **`matchList`** says where each match is: the field as the item declared it, and the positions in its text, counted as a page counts a text (UTF-16 code units).
- **A hit is an item as it is now**: its metadata of now, and its record when it has one. An item that is gone, that turned the feature off, or that is marked deleted (unless `isDeletedIncluded`) is never a hit.
- **Only items that turn the feature on are found**, and only the fields they declare.
- **What an item is found by follows its writes, a moment later.** No write waits for it or fails by it. `total` may count a hit that the answer leaves out as no longer true.
- **`partition/index/sync`** makes what the items of one partition are found by again from the items: `count` items of it are found by a search, `removedCount` things nothing stood behind were dropped. It is what brings back what was missed (a service whose index was away for long), and it changes no item and no revision.
- **`limit`** is at most `searchLimitMax` hits at once (`-10`).
- **Partitions of an app** are searched by a session that meets the app ([What an app asks](#what-an-app-asks)): a search of the whole space holding one, or naming one, is refused otherwise, never answered with its hits left out.
- **A deployment without the set** answers both routes `-3` (`data.reason: featureUnserved`). One whose index is not available to the account, or cannot answer now, answers `-4` with the reason; items are written and read as ever.

### Records

```text
POST /record/set      { key, kind?, name?, pathList?, itemId? }     { record, revision }    name: null removes it;
                                                                                           with itemId: a new record of an existing item
POST /record/remove   { key }                                       { revision }            the record only; its item stays
POST /record/order/set { keyList }                                  { revision }            the order of the list

record = { key, kind, itemId, name?, pathList? }
```

A key is unique in the partition, and an item has one record at most: a second record of an item, or the key of another item, is `-1`. `record/set` of a key the partition does not have makes a record when it names an `itemId`, and is `-3` when not. An empty `pathList` removes the paths, as `name: null` removes the name. `record/order/set` puts the keys it names first, and the records it does not name after them in the order they had. Whether a key or a path is unique **in the whole object**, across its partitions, and whether the type of the object accepts the asset, is checked by the page, which knows the other partitions and the type; the service knows one partition.

### Large data

The data of a version travels inside the request or the answer while it is small, and through S3 directly when it is not.

```text
writing    size <= limit.dataInlineMax     text | dataBase64 in the body of item/create, item/update, item/import
           larger                          POST /data/upload/begin { space, partitionId, size, contentType? }
                                             -> { uploadId, url, method: "PUT", headerMap, timeExpire }
                                           the page PUTs the bytes to url with headerMap, then names uploadId in the write
reading    a text version, small           version.text
           a binary version, small         version.dataBase64
           larger, text or not             version.dataUrl: a signed url to GET the bytes from, valid for a few minutes
```

An answer of `item/get/list` holding many versions switches to `dataUrl` for the rest once its inline data passes what the service sends in one answer (config of the deployment, not one of `limit`), so a reader takes whichever of the three ways a version comes.

An upload is used by one write, in the partition it was begun for; an `uploadId` that is not there (not sent yet, expired, used) is `-3`. `timeExpire` follows the `timeZone` of the request, as every time the service writes.

### Uploads in parts

The api set `upload`, where `/status` lists it: the bytes of one version sent as **parts**, each signed for its size and its SHA-1, which the service checks. A page sends parts side by side, shows how far it got, pauses, and resumes later (after a reload too: it asks which parts the service holds), and sends again only a part that failed. A completed upload is named by a write exactly as an upload of `/data/upload/begin` is: `uploadId` in `item/create`, `item/update` or a version of `item/import`, used by one write (a second is `-3`).

```text
POST /data/upload/parted/begin    { space, partitionId, size, contentType?, partSize?, meta? }
                                    -> { uploadId, partSize, partCount, timeExpire }
POST /data/upload/parted/target   { space, uploadId, partList: [{ partNumber, sha1 }] }        at most 100 parts
                                    -> { partList: [{ partNumber, size, url, method: "PUT", headerMap }], timeExpire }
GET  /data/upload/parted/get      ?space&uploadId  -> { upload, partList: [{ partNumber, size, sha1 }] }   the parts held
POST /data/upload/parted/complete { space, uploadId, hash } -> { uploadId, size, hash }
POST /data/upload/parted/abort    { space, uploadId } -> {}
GET  /data/upload/parted/list     ?space           -> { uploadList: [upload] }   not named by a write yet
upload = { uploadId, partitionId, size, contentType, partSize, partCount, meta, status: open | complete,
           timeBegun, timeExpire, hash? }
```

- **The parts.** `partSize` asked is held within `upload.partSizeMin` and `partSizeMax` (`partSizeDefault` when absent), and made larger when `size` would take more than `partCountMax` parts; every part has that size but the last, which has what is left. `size` is 1 byte at least, and within `dataSizeMax` and what is left of `spaceSizeMax` (`-10`).
- **A part is PUT** to its url with its `headerMap` (the base64 of its SHA-1, `x-amz-checksum-sha1`), and a body of exactly its size: another size or another SHA-1 than signed is refused with `403`, a body whose SHA-1 is not the one said with `400`, by S3 itself. The urls are valid a few minutes: a page asks again for the parts it has not sent.
- **Resuming**, a page asks `get` for the parts held, each with the SHA-1 it came with, and sends what is missing, and again a part of its file whose SHA-1 is another now (the file changed meanwhile): what is completed is then the file as it is.
- **Complete** takes `hash`, the SHA-1 of the whole bytes in hex, as the hash of every version is: the page reads every part in order and says it, since the service checks each part but never reads the bytes. It asks every part `1..partCount` of its size: a part missing is `-1`, its number in `data.partMissingList` (one of another size in `partWrongList`). Asked again with the same hash it answers the same. The version is bytes (`isText: false`) and kept in object storage.
- **`meta`** is a json object of at most 1 KB the page keeps with its upload (the name, size and time of a file, to find its upload again in `list` when it resumes); the service reads nothing of it.
- **A session lasts `upload.expireDay` days**: after it, it is `-3` everywhere and its parts are gone. `abort` gives one up at once. Removing a partition or a space removes its uploads.
- A deployment without the set answers its routes `-3`; a page asks `/status` first.

### Where the bytes are kept

How the bytes travel (above) and where the service keeps them are two things. The service keeps the bytes of a version either in its **database** (a row of the table: quick to read with the index, dear by the byte) or in its **object storage** (an object of the bucket: cheap by the byte, one more request to read). An item may say which it prefers, `storagePreference`, written by `item/create`, `item/import` (in its `item`) and `item/meta/set`:

| `storagePreference` | the bytes of a version written from then on are kept |
| --- | --- |
| `''` (absent: the service decides) | in the database up to `limit.dataRowAutoMax`, in object storage when larger |
| `database` | in the database while they fit a row (`dataInlineMax`), in object storage when larger |
| `objectStorage` | in object storage, however small |

- **A preference is a wish, never a condition.** No write is refused for it, and bytes too large for a row go to object storage whatever the item prefers. Each version says where its bytes are, `dataPlace: database | objectStorage` in the `versionList` of the item, so a reader of the index knows what a read will cost.
- **It applies to what is written after it.** Changing it with `item/meta/set` moves no bytes: the versions written before stay where they are, and the next write follows the new preference.
- **It does not change how bytes travel.** Small bytes are said inline and larger ones go by an upload whatever the preference; the service puts inline bytes into the bucket for `objectStorage`, and keeps uploaded bytes in a row when they fit and the item prefers the database.
- **A value outside the three** is `-1`. An item written before the field existed has `storagePreference: ''`, and its versions the `dataPlace` the service gave them.
- **Moving a partition carries it**: `item/import` brings the item with its preference, so the target keeps the bytes as the source was asked to. A local storage type (the folders of a doc page) has one place for bytes and keeps the preference only to hand it on ([the storage layer](../../../main/doc_page_impl_asset_storage.md#a-preference-of-where-bytes-are-kept)).

## Revisions and the cache

The page keeps a copy of what it read (the index of each partition, the data of the versions it showed) and uses the revision to know when the copy is stale:

```text
page start, or a refresh
  -> GET /partition/get  revisionKnown = the revision of the cached index
       -> isSame: true                    the cache is the truth: nothing else is read
       -> isSame: false                   the new index replaces the cached one; a cached version whose hash
                                          is no longer the one of its version is dropped
a write of the page
  -> the answer carries the revision after it
       -> the revision known + 1          nobody else wrote: the answer is applied to the cache
       -> more                            somebody else wrote meanwhile: the index is read again
the data of a version
  -> cached under (itemId, versionId, hash): bytes never change under one hash, so they are never asked twice
```

How long the page trusts the cache before it asks (`cacheMode`, refreshing on focus or by a timer, the Refresh button) is the page's business and is described with the storage layer (`@react-doc/main/doc_page_impl_asset_storage.md#the-cache-of-a-remote-point`).

## Moving data between points

A partition, or one item, moves between a local point and this one, or between two remote points, **through the page**: it reads from one side and writes to the other.

```text
a partition to this point                     a partition away from this point
  -> partition/create (its identity)            -> partition/get: the records, the items
  -> for every item:                            -> for every item: item/get/list with every version
       read every version at the source         -> written at the target with its history
       item/import { item, versionList, record }-> partition/delete (or it is kept as a copy)
  -> partition/get: every hash compared
  -> the bind of the partition is switched
```

`item/import` replaces an item of the same id, so a transfer that stopped halfway is simply run again.

## Notifications

A deployment may offer the **notification channel** of this package ([its contract](notify-contract.md)): the page keeps a WebSocket to the service and hears of every change made to the partitions of its spaces, by any tab, device or program. It is on where both say so: the deployment lists `notify` in `apiSetList` of `/status`, and the point says `config.isNotifyEnabled: true`. A point asking a deployment without it shows a problem of the point and is asked as before.

```text
POST /notify/ticket   { space?, topicList? }    { ticket, url, timeExpire, topicList, pingIntervalSec }
                                                -3 where the deployment has no channel
topic   space/{key}      every change of the partitions of that space of the account
```

- **One topic per space.** `space/{key}` names a space by its key in the account of the ticket, whether it exists yet or not: a channel opened before the first write of a point hears of that write, and a space made again under its key is heard again. A page subscribes to the space of each point it holds partitions of, and leaves out the notifications of partitions it does not hold.
- A ticket naming no topic opens a channel that hears nothing until it subscribes; `space` alone stands for `topicList: ["space/{space}"]`.
- **A space of an app** ([What an app asks](#what-an-app-asks)) is heard from a ticket naming it, which is given to a session that meets the app. A `subscribe` to it on a channel that is open is refused (`-8`, `data.reason: topicTicketRequired`, `data.app`): a frame carries no session to ask. The page asks a new ticket naming it.

| event | when | `detail` |
| --- | --- | --- |
| `partitionChanged` | a write grew the revision of a partition: its items, its records, its name, its deletion mark | `{ partitionId, ownerRef, partition, revision, isDeleted, itemIdList, isItemIdListComplete }` |
| `partitionCreated` | `partition/create` made a partition | the same, `revision: 0`, `itemIdList: []` |
| `partitionRemoved` | a partition was removed for good (its purge finished) | `{ partitionId, ownerRef, partition }` |
| `spaceRemoved` | the space was removed (`space/delete`) | `{ key }` |

- **One notification per request and partition.** A request writing in several steps (`group/move` of a large group) tells its last revision once. `itemIdList` holds the items the request wrote or removed (an item whose record alone changed included), the first 100: `isItemIdListComplete: false` when there were more. A write that changed nothing tells nothing.
- **The actor** is the account of the request and its `X-Client-Instance-Id`, so a page tells its own writes from the others ([the client instance](../../../main/doc_page_impl_client_instance.md#what-a-client-does-with-it)). A change made through an account link carries `linkId` beside them.
- **What the page does** with `partitionChanged`: nothing when it holds that revision already or the actor is itself (its answer brought it); else `partition/get` with the revision it holds, as a refresh. `partitionRemoved` and `spaceRemoved`: the partitions concerned are read again, which finds them gone. After a channel opens again, every partition of the point is read again, the notifications in between being lost.

## The service on AWS

The sub-project `_doc_page_storage` of `aws_oa` holds the implementation and its own design document (`doc_page_storage_impl.md`): the tables, the bucket, the role, the ensure script and the tests. What matters to a reader of this contract:

- **Nothing runs while nobody asks.** An http api of API Gateway, one Lambda function, a DynamoDB table billed per request and an S3 bucket: no instance, no minimum fee.
- **The limits** answered by `/status` are config of the deployment, and protect the account's bill: the size of one version, the size of a space, the number of spaces of an account.
- **A change of this document comes first.** `contractVersion` grows when a route changes meaning; the service answers the version it implements, and the page refuses a service of another major version with a problem of the point.
