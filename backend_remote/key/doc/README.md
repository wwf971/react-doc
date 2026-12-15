<!-- Keys of the services of the remote backend of react-doc: what lets a program (the command line of react-doc, a job of a ci) ask some routes of a service as an account, without a person's session. What a key is, what it may open, the door it is sent to, how the access rules and MFA hold for it, the routes that make and revoke one. The same for every service (the frame); each service says what its keys may be given. Parent document: @react-doc/backend_remote/README.md. On AWS: @aws_oa/aws_utils/remote_service_util.py, remote_key_util.py. -->

# Keys

A person signs in in a page and gets a session: a credential that ends within an hour and is refreshed while the page is open, with a second factor where the rules ask one. A program has no page. It needs a credential that **lasts**, that it **holds in a file or an environment**, and that **does less than the account can**: a job that pushes the docs of one doc page should not be able to remove a vault.

A **key** is that credential. A person makes it in a console, for one purpose, and gives it to a program.

<!--renderComp=DiagramText-->
```text
a person, signed in (with MFA where the rules ask)
  console of the vault service: Guide, New push key    -> the token, shown once:
                                                          rdk_{userId}_{keyId}_{secret}
a program (react-doc remote push, a job of a ci)
  POST {service}/k/version/push    Authorization: Key rdk_…
    -> the service reads the key: its row, the hash of its secret, when it ends
    -> the account: not disabled, the roles it holds NOW, the access rules of the service
    -> a grant of the key opens this route for what the request names
    -> answered as the account; the action it starts says the key
```

## The concepts

- **A key** belongs to one account at one service. It has a name, its **grants**, when it ends (at most a year), when it was last used, and the **level of the session that made it**: how that session began and the second factors it had passed (`level: { way, factorList }`; `isMfaPassed` beside it, as before). Its secret is shown once, when it is made, and kept nowhere: the service keeps a hash of it.
- **A grant** is one permission over named things: `version.push` over a vault, or over one doc page of it. A permission opens a few routes, and answers them only when the request names what the grant names. A key has a list of grants.
- **A permission** is declared by the service, with the routes it opens and what a grant of it names. A service that declares none gives no key.
- **Its token** is what a program sends: `rdk_{userId}_{keyId}_{secret}`, as `Authorization: Key {token}`.
- **The key door** is the paths below `/k/` of a service: `GET {url}/k/version/list`, `POST {url}/k/version/push`. A request there is read as a request with a key, never with a session.

## What holds for a key

| | a session (a page) | a key (a program) |
| --- | --- | --- |
| who it is | the account signed in | the account that made it |
| its roles | what its token says | what the account holds **now** (read where accounts are kept) |
| the access rules of the service | applied | applied the same |
| where a rule asks MFA | the session passed it | the session that **made the key** had passed it |
| where an app asks more of the data reached ([apps](../../config/doc/README.md#apps)) | the session meets it (or steps up) | the session that **made the key** met it (`-8 keyMfaRequired` otherwise: a program is asked no code) |
| which routes | every route the rules serve | the routes its grants open, for what they name |
| what every account shares (the level `system`) | where the rules serve it | never |
| making and revoking keys | yes | never: a key makes no key |
| the actions it started | all of the account | only those, read by `action/get` |

- **A key never outlives the account's right to it.** An account that loses its role, is disabled, or is asked MFA since the key was made, has its keys refused at once. A key past its end is refused (`-7` `keyExpired`); a revoked one is no key (`-7`).
- **Nothing tells a wrong key from a revoked one**: both are `-7`, and the answer says nothing of which account a key would be.
- **A program never asks the level `system`**: what changes what other accounts find (offering a template, attaching a domain, upgrading a product) is a person's, signed in.

## The routes

Every service that gives keys answers, at the door of a page (a person signed in) and at the maintenance door:

```text
GET  /key/list      { keyList, permissionList, isKeyDoorOn, pathPrefix }
POST /key/create    { name?, grantList: [grant], expireDay? }      { key, token }   the token once
POST /key/revoke    { keyId }                                       {}

key   = { keyId, name, grantList, tokenHint,            tokenHint: rdk_…{the last 4 of its secret}
          isMfaPassed, level: { way, factorList },      the session that made it: how it began, what it passed
          actor, timeCreated, timeExpire, timeUsed, isExpired }
grant = { permission, …what it names }                  { permission: "version.push", vaultId, docPageId? }
permission = { permission, label, says, scopeList: [{ key, isRequired }] }
```

- **`key/create`** checks each grant: a permission of the service (`-1`), what it names is the account's (`-3`). `expireDay`: 1 to 365, 90 when left out. An account holds at most `keyCountMax` keys of a service.
- **`level`** is what the key keeps of the session that made it, so the key is served where that session would have been. A key made before keys kept it, or made at the maintenance door, is read as before: it began with the password, and passed the authenticator where `isMfaPassed` says so.
- **`GET /status`** says whether the service takes keys and what they may be given: `key: { isKeyDoorOn, pathPrefix, permissionList }`.

| code at the key door | means |
| --- | --- |
| `-7` | no key, a key that is none (mistyped, revoked), or `keyExpired` |
| `-8` `keyNotAllowed` | no grant of the key opens this route for what the request names |
| `-8` `keyMfaRequired` | the rules ask MFA of the account's role, and the session that made the key had not passed it; or an app asks more of the data reached than that session met (`data.app`) |
| `-8` `roleRequired`, `accountDisabled` | as for a session, with the roles the account holds now |
| `-8` `keyDoorOff` | the service takes no key where it runs |

## What each service gives

| service | permission | opens | names |
| --- | --- | --- | --- |
| vault | `version.push` | `version/push`, `version/list`, `version/get`, `doc-page/get`; `upload/begin`; `action/get` of its own actions | a vault, and a doc page of it (left out: every doc page of the vault) |

A new permission is a few lines of the service that keeps what it opens: its label, its routes, what a grant of it names, and a check that what is named is the account's.

## What a backend has to do

1. keep a key as a row of the account, with a hash of its secret, never the secret;
2. answer the paths below `/k/` without asking a session (on AWS: routes of the http api with no authorizer, `ANY /k/{proxy+}`), and read the key there;
3. read the account of a key, and the roles it holds now, without a token (on AWS: its profile in the user table, its groups in the user pool).

## What is left for later

- **Keys of the deployment service** (a ci that builds and places what it pushed).
- **A key bound to where it is used from** (an address, a repository), and a trust that needs no stored key.
- **A console of every key of the account** across the services, beside the account itself.
