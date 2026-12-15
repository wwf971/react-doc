<!-- Account links of the remote backend of react-doc: a public link of an ACCOUNT. Anyone holding it uses one app as that account, without signing in: reading only, or reading and changing, as its owner said. What a link is, what it may and may never do, the door it is sent to (the link door of a service), how each service limits a request that came by one (its routes, the app of the link, reading or changing), the routes that issue and open one, and what the page does with one (a session of a link, the read-only mode). Kept by the accounts, read by every service that opens the door. Parent document: @react-doc/backend_remote/README.md. The contract of a public link as a page manages it: @react-doc/package/public-link/doc/README.md. On AWS: @aws_oa/aws_utils/account_link_util.py, @aws_oa/_0_auth_cognito. Keys, the credential of a program, are a sibling: ../../key/doc/README.md. -->

# Account links

A person signs in and uses an app as themselves. Sometimes they want **somebody else to use it as them**, without that person registering: to show what they made to a friend, to let a colleague try the app with what is already in it. An **account link** is that: an address its owner issues for **one app**, which opens the app **as the owner's account** to anyone holding it.

<!--renderComp=DiagramText-->
```text
the owner, signed in                              anyone with the address
  in the app: Public links, New link                opens it: no account, no sign-in
    for the app "map-styles"                        ┌────────────────────────────────────────┐
    gives   Read only | Read and change             │ the app, as the owner's account        │
    valid   7 days                                  │   read:  sees what the owner sees      │
    -> an address, copied and sent                  │          there, changes nothing        │
                                                    │   edit:  uses the app as the owner     │
  later: changes it, revokes it, forgets it         │          does there                    │
                                                    └────────────────────────────────────────┘
```

It is a [public link](../../../package/public-link/doc/README.md) like the link of a canvas or of a conversation (a token, permissions, a validity, states by the clock, revoked at once), with one difference: **what it opens is not a thing of one service but an account, in one app**. So it is kept where accounts are kept, and every service the app relies on reads it.

## The concepts

- **An account link** belongs to one account. It names **the app** it opens and **what it gives**, ends when its owner said, and is revoked by its owner at any time.
- **The app** (`app`) is the key a doc page names itself with at the services (letters, digits and `. _ ~ -`, at most 64): the same key its conversations are filed under (`docPage`), its model calls are counted under (`app`), and its space at the storage service is named by (`space`). A link opens what the account has **under that key**, at every service, and nothing else of the account.
- **What it gives** (`permissionList`):

  | id | label | a holder of the link |
  | --- | --- | --- |
  | `read` | Read only | sees what the account has in the app. Changes nothing, asks no model |
  | `edit` | Read and change | uses the app as the account does: changes what it has there, asks a model with the keys the account may use there |

  A link gives `read` at least: `[read]` or `[read, edit]`. **The permission of a request** is `edit` where the link gives it, else `read`.
- **Its token** is what the address of the link carries, and what a page that opened it sends with every request: `Authorization: Link {token}`.
- **The link door** is the paths below `/l/` of a service that opens it: `POST {url}/l/api/call`. A request there is read as a request of a link, never of a session.
- **A session of a link** is what a page holds after it opened one: the account it acts as, the app, the permission, and the token. It lasts as long as the tab, and is no session of the account: nothing a person signed in could do to the account itself is reached with it.

## What holds for a link

| | a session (a person signed in) | a link (anyone holding it) |
| --- | --- | --- |
| who it is | the account signed in | the account that issued it |
| its roles | what its token says | what the account holds **now** (read where accounts are kept) |
| the access rules of a service | applied | applied the same |
| where a rule asks MFA | the session passed it | the session that **issued the link** had passed it |
| data of an app that asks more ([apps](../../config/doc/README.md#apps)) | the session meets what the app asks (it may step up) | the session that **issued the link** met it: the link keeps the level of that session (how it began, the factors it passed) |
| which services | every service | those that open the link door (below); any other has no such path |
| which routes | every route the rules serve | the routes the service lists for a link, each for `read` or for `edit` |
| what of the account | everything | what it has **under the app of the link** |
| the account itself: its name, its password, MFA, its keys of models, its links, its roles | yes | **never** |
| what every account shares (the level `system`) | where the rules serve it | never |
| making, changing, removing instances of services | yes | never |

- **A link never outlives the account's right.** An account that is disabled, that loses the role a service asks, or that is asked MFA since the link was issued, has its links refused at once. A link past its end, and a revoked one, are refused from that moment (`-7`, `data.reason`: `linkExpired`, `linkRevoked`, `linkUnknown`).
- **Reading is decided by the service, never by the page.** A page that opened a link with `read` shows no way to change anything; a request that would change something is refused by the service all the same (`-8`, `data.reason: linkReadOnly`).
- **What a link does not open is refused, not hidden** (`-8`, `data.reason: linkNotAllowed`): a route a service does not list for links, a thing of another app, anything of the account itself.
- **A link issues no link, and no key.** Only a person signed in does.
- **A link of an app that asks more is the owner's to see with what the app asks.** Listing, issuing and changing the links of such an app asks the session of the owner what the app asks (the page steps up); revoking and removing ask nothing more. So a session that does not meet the app cannot take a link a session that did issued.

## The routes of the accounts

Kept by whoever keeps the accounts (on AWS: the account service). The five of the owner are the [link api](../../../package/public-link/doc/README.md#the-contract) of the package public-link, asked by the account signed in (a session, where the account must use MFA: one that passed it), never by a link:

```text
POST /me/link/list     { app? }                                   { linkList: [link], describe }
POST /me/link/create   { app, permissionList, expire, note? }     { link }
POST /me/link/set      { linkId, permissionList?, expire?, note? } { link }
POST /me/link/revoke   { linkId }                                 { link }
POST /me/link/remove   { linkId }                                 { linkId }

link     = the link of the package public-link: { linkId, token, key, url: "", target: { app },
           permissionList, note, state, stateHistory, timeExpire, timeCreated, timeChanged }
           key: the token (what the address carries); app: also said beside target, as link.app
describe = { permissionList: [{ id: read, … }, { id: edit, … }], durationSec, linkCountMax }
```

- `list` without `app`: the links of the account, of every app. An account keeps a limited number of links that are not revoked (`-10 linkCountMax`; 50).
- **The page builds the address** (`url: ""`): only it knows where its app is opened ([the address of a link](#the-address-of-a-link)).

One route is answered to anybody, without an account. It is what a page asks first when it is opened by a link: who it is going to act as, and what it may do.

```text
POST /link/open   { token }
  -> { link:    { linkId, app, permissionList, permission, state, timeExpire, timeExpireMs },
       account: { userId, userName, name },
       roleList }                                the roles the account holds now
```

A token that is none, a link revoked or past its end, an account disabled: `-7` with `data.reason` (`linkUnknown`, `linkRevoked`, `linkExpired`, `accountDisabled`), and nothing of the account. The note of a link is never answered here.

## The link door of a service

A service opens the door by answering its routes below `/l/` too, with no check of a session in front of them, and reading the token itself. For every request there:

1. **The link**: its row found by the hash of the token; unknown, revoked or past its end: `-7`.
2. **The account** it belongs to: not disabled (`-8 accountDisabled`), the roles it holds now, the access rules of the service at the level `use` as for a session. Where a rule asks MFA, or the account must use it: the session that issued the link had passed it, and the link was issued since the account was asked to (`-8 linkMfaRequired` otherwise).
3. **The route**: one the service lists for a link, and the permission it lists it for is given by the link (`-8 linkNotAllowed`, `-8 linkReadOnly`).
4. **The app**: what the request names is of the app of the link (a service says how: below). And where the data it reaches is of an app that asks more ([apps](../../config/doc/README.md#apps)), the session that issued the link met it (`-8 linkMfaRequired`, `data.app`, otherwise: its owner issues it again, signed in as the app asks).
5. It is answered **as the account**, with the link said beside it: whatever a service keeps of who did something (an actor of a change) says the link.

A service that opens no door has no such path: a link reaches nothing of it.

### The backend service subsystem

Its routes for a link:

| route | for | |
| --- | --- | --- |
| `GET /instance/resolve`, `GET /instance/get`, `GET /template/get`, `GET /job/get` | `read` | what a page needs to find an instance and the module of its template. Of an instance, not its health (what it keeps across every app); of the jobs, those the link started |
| `POST /api/call` | `read` | the api decides (below) |
| `POST /channel/open` | `edit` | a channel is what a stream api is listened to on, and no api that only reads is one |
| any other | never | no instance is made, changed, enabled or removed by a link; nothing of a template is set |

**An api says what a link may ask of it** (`linkAccess` of its declaration: `read`, `edit`, `none`). **An api that says nothing is `none`**: a provider that has not said how it keeps a link inside its app answers no link, so a service written before links, or without them in mind, is closed to them as it is. A stream api is `edit` at least. The subsystem refuses a call the link does not give before the provider is asked (`-8`: `linkReadOnly`, `linkNotAllowed`).

**The caller says the link.** `caller.user` of a call made by a link carries it, and a provider reads it as it reads the roles:

```text
caller.user = { userId, userName, roleList, levelList: ["use"],
                link: { linkId, permission: read | edit, app } }      link absent: a session
```

It is handed on unchanged when an instance calls another for the same person (a conversation service asking a model service): what a link may ask is checked for the call the link itself makes, and a provider reached through another reads the link and decides. **A provider keeps a link inside its app**: whatever it files under a key of a doc page, it answers a link only what is filed under `link.app`.

- **The conversation service**: the conversations and prompts of the doc page `link.app` alone (a `docPage` a call names is that app or absent; a conversation of another doc page is none, `-3`); a chat completion is asked as the app `link.app`, whatever the call says. `read`: what lists and reads them, the models, an attachment by its name. `edit`: what makes, changes and removes them, a message appended, a chat completion, an attachment kept. `none`: the keys of the account (`keyAdd`, `keyUpdate`, `keyRemove`), the public links of a conversation, `cleanupRun`. `keyList` is `read`, since a page needs it to say which key a call will be asked with; a link is answered the keys of the account without their two ends.
- **The model service**: a call is of the app `link.app`, whatever it says (a key group limited to apps answers by that). `none`: the keys of the account, what it used, and everything of whoever runs it.

### The storage service

A link is of **one space**: the space whose key is the app of the link. Every request names it (`space`), and any other is refused (`-8 linkNotAllowed`); `GET /space/list` answers that space alone.

| routes | for |
| --- | --- |
| `GET /account`, `GET /space/list`, `GET /space/get`, `GET /partition/list`, `GET /partition/get`, `POST /item/get/list`, `POST /item/search`, `POST /notify/ticket` (the topic of that space alone), reading an upload in parts | `read` |
| `POST /space/ensure`, `POST /partition/create`, the items (`create`, `update`, `meta/set`, `move`, `delete`, `restore`, `lock/set`, `remove`, `import`), versions, dependencies, groups, records, uploads | `edit` |
| `POST /space/delete`, `POST /space/meta/set`, `POST /partition/delete`, `POST /partition/rename`, `POST /partition/restore`, `POST /partition/index/sync` | never |

### The deployment service (a product)

The pages of a product are served to whoever holds its cookie, which a person gets at a way in by signing in ([Products](../../product/doc/README.md)). A link is another way in, answered to anybody:

```text
POST /gate/link/enter   { key, token }       -> what POST /gate/enter answers (the cookie of the target)
```

`key` is the target of the product. Let in: a link that is active, of an account the product lets in (its owner, or an account holding its role now). The cookie ends with the link, at the latest. It opens no route of the deployment service: that service has no link door.

## The page

### The address of a link

A page is opened by a link through what its address carries, read by the auth layer of the page as any return to it ([the auth layer](../../../main/doc_page_impl_auth.md)):

```text
{page}?auth=cognito.link&token={token}                      a page served to anybody
{product}/__gate/?key={target}&auth=cognito.link&token={token}     a product: its way in, then its entry
```

The owner's page builds it (`urlBuild` of the package public-link), from where it is itself opened.

### A session of a link

The auth kind of the accounts takes the token off the address, asks `POST /link/open`, and hands the auth layer **a session of the account that is of a link**:

```text
session.identity = { userId, userName, name, roleList,
                     link: { linkId, permission: read | edit, app, timeExpire } }
session.keep     = session          the tab alone: never written where another tab reads it
credential       = { token, tokenType: "Link", pathPrefix: "/l" }
```

- **A consumer asks as before** (`credentialGet`): whatever builds a request sends `Authorization: {tokenType} {token}` to `{url}{pathPrefix}{route}`, so a service is asked at its link door without knowing more.
- **It never replaces the session of a person signed in** in the same browser: it is kept for the tab, and that tab uses it while it lasts. Leaving it (the account control: **Leave**) forgets it, and the tab is whoever was signed in before.
- **Nothing of the account itself is offered**: no Account…, no change of a password, no keys kept at a service, no links.
- A service that answers `-7` for it (revoked, ended) ends it: the page says that the link works no more.

### The read-only mode

**A page asks the auth layer what the person may do** (`authStore.sessionAccessGet(providerRef)`: `full` for a person signed in, `edit` or `read` for a link, `none` signed out) and every part that writes follows it:

- the partitions of frontend objects kept at a storage point of that provider say why they cannot be written (`This link only reads`), so everything that writes through an object is off with its reason;
- an app shows what it has without its ways to change it: no Edit, no Save, no New, no Delete; a control that stays visible is greyed and says why.

The service refuses what a page lets through all the same.

## Where it is kept, on AWS

- **The rows** are in the table of the users (`@aws_oa/_0_auth_cognito`), which every service already reads for the profile of an account: `{user id} / link#account#{linkId}` and the row of its token `lt#{sha256(token)} / token`, by `LinkBook` (`@aws_oa/aws_utils/public_link_util.py`). `@aws_oa/aws_utils/account_link_util.py` is the one place that reads and writes them: the account service through it, a service at its link door through it.
- **A door** is two routes of the API of a service without an authorizer, `GET /l/{proxy+}` and `POST /l/{proxy+}`, as the key door is.

## Not here yet

- A link names one app. One link for several apps, or for one thing of an app (one map), is not here.
- A holder of an `edit` link cannot be told apart from another holder of it: what they change is the account's, with the link as its actor.
- A link is not counted or metered apart from its account: what a holder asks of a model is counted where the account's is.
- What a link was let do is not withdrawn at once everywhere: the services refuse a revoked link at its next request, while the cookie of a product's pages (static files) lasts until its own end, an address signed for a file its few minutes, and a channel that was open until it closes.
