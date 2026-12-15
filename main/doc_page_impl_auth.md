<!-- Design of the auth service layer: signing a person in against an identity provider, holding the sessions that succeeded, and handing a credential of a session to whoever must prove who the person is. Parent document: doc_page_impl.md. Its first consumer is the asset storage service layer (doc_page_impl_asset_storage.md#points-of-the-page); its first kind is brought by the package aws-utils. -->

# Auth Service Layer: Design

A page that reaches a backend on its own (a [storage point of a remote type](doc_page_impl_asset_storage.md#points-of-the-page), a component calling a service) has to say who is asking. The **auth service layer** is where that is decided, once for the whole page: it signs a person in against an **identity provider**, keeps the **session** that results, and hands a **credential** of it to whoever asks. A storage point does not sign anyone in, and an identity provider does not know what a storage point is; the layer stands between them, so one sign-in serves every part of the page that needs it.

```text
a consumer                                the auth layer (DocAuthStore)                 an identity provider
  a storage point "cloud"   credentialGet   sessions, one per auth provider   kind cognito   Amazon Cognito
  a mode of an object      ───────────────►   signedIn: who, until when     ◄────────────►  (a user pool)
  any component             { token }         the kind's own: its tokens     refresh, sign out
                                                    ▲
                                                    │ signInOpen
                                              the sign-in dialog: drawn by the kind, inside the page
```

The layer knows no identity provider. What it knows is the shape every provider is given: a **kind** (code, brought by a package) and **providers** (frontend objects a doc page keeps).

## The concepts

- **An auth kind** is the code for one sort of identity provider: how its config reads, how a session is checked, refreshed and ended, and the component of its sign-in dialog. A package brings it; `cognito` of the package `aws-utils` is the first.
- **An auth provider** is one identity provider a person can sign in with, as a doc page has it: a **frontend object** whose type is the type of a kind, with its config in `metadata.auth` of its entry (a user pool, a client). It is named by its reference, `frontend:{id}`, by whatever uses it.
- **A session** is a succeeded sign-in of one provider: who the person is (the **identity**), until when, and what the kind keeps to prove it (its tokens). One session per provider and browser.
- **An account** is what a person signs in with at a provider: the identity of a session is the account it stands for.
- **A role** is a name an account holds that says what it may do beyond signing in. `identity.roleList` carries the roles of the account signed in; how a provider keeps them is its kind's (the groups of a Cognito user pool). One role is the layer's own: **`account-admin`**, the account that manages the accounts of its provider ([Accounts and roles](#accounts-and-roles)).
- **A consumer** is whoever asks a session for a credential, saying who it is: `{ kind, id, label }` (a storage point, a component).
- **A credential** is what a consumer sends to a backend: a token good now, refreshed by the kind when it is about to end.

## Who is the truth of what

| what | its truth | read by |
| --- | --- | --- |
| which kinds exist | the packages the page imports (`auth-kind.yaml`) | the development server, which hands the page their modules |
| which providers exist, their config | the frontend objects of the types of the kinds: their entry asset | the layer, through the frontend object layer |
| who is signed in | the session the browser keeps (`localStorage` or `sessionStorage`, as the person chose) | the layer |
| whether a session is still good | the identity provider: a refresh it refuses ends the session | the kind |
| who the person is to our backends (their user id) | the backend, which tells the layer (`identitySet`) | consumers, the modes of a provider |

Nothing secret is in a file: a provider's config is public by design (a pool id, a client id), and tokens live in the browser only.

## Auth kinds of a package

A package declares its kinds in a file at its top, as it declares types in `type.yaml`:

```yaml
# {package}/auth-kind.yaml
authKindList:
  - id: cognito                          # lower case letters, digits, "-": unique in the page
    label: Amazon Cognito
    description: signs a person in against a Cognito user pool, from a form inside the page
    typeId: aws-utils.auth-cognito       # the frontend objects of this type are its providers
    module: { entry: ./comp-mdx/auth/auth-kind-cognito.js, export: authKindCognito }   # relative to the file
```

The development server reads the files (`doc-auth-config.ts`), imports each module into the page like a component (`docAuthKindList` of the virtual module), and reports what is wrong with a file without stopping the page. The first declaration of an id is kept. What a kind exports:

```text
configRead(metadataAuth)                  -> { config, message }      message '' when the config can be used
sessionCheck({ config, data })            -> { isUsable, identity?, timeExpire? }   of what the browser kept
credentialGet({ config, data, consumer }) -> { code, message, data: { token, tokenType, timeExpire,
                                               session?: { data, identity, timeExpire } } }
                                             a credential good now; refreshed when needed (data.session: what the
                                             layer keeps from now on, never handed to a consumer); code -7 when
                                             the session cannot be used any more
signOut({ config, data })                 -> the session ended at the identity provider
signInModelCreate({ provider, authStore, intent, notice })
                                          -> the state of one sign-in form, the kind's own. intent: what
                                             it opens for, signIn or signUp; notice: what a return left to say
SignInComp                                the component drawing that state: ({ model, provider, authStore, reason })

optional, for a kind a person comes back to the page for:
returnRead({ url })                       -> { paramList, … } | undefined   what the address the page opened
                                             with carries for this kind; paramList: the query parameters
                                             that are its own
returnTake({ provider, data, authStore }) -> { code, message, data?: { session?, notice?, url? } }
                                             what came back, taken for one provider; -3: not that provider's

optional, for a kind whose providers show a person their own account:
accountMode                               the mode of a provider where a person sees and changes their
                                             account; Account… of the session line opens it

optional, for a kind whose sessions a backend may ask more of than who they are (below):
stepUpModelCreate({ provider, authStore, refusal, reason })
                                          -> the state of one step-up: what passes the refusal now (a code,
                                             a factor set up, a sign-in again by a way let in)
StepUpComp                                the component drawing it, in the step-up dialog of the page

optional, for a kind whose accounts issue links (a session of a link, below):
linkApiCreate({ config, credentialGet, app })
                                          -> the link api of the accounts for one app: list, create, set,
                                             revoke, remove, each answering { code, message, data }
linkUrlBuild({ config, link, pageUrl, gate })
                                          -> the address a holder of a link opens
```

A kind keeps no state of its own: what it needs between calls is the `data` of the session, which the layer keeps and gives back.

## Providers

An auth provider is a frontend object, so it is created, named, moved and shown like any object, and a document shows it with the entry component in the modes its type brings (the package `aws-utils`: `session`, and `admin`, the console of an account admin).

```yaml
# the entry asset of an auth provider
name: My account
type: aws-utils.auth-cognito
metadata:
  auth: { region: us-east-1, userPoolId: us-east-1_AbCdEfGhI, clientId: 1example23456789 }
```

`providerGet(ref)` answers a provider with a state the page can say:

| state | means |
| --- | --- |
| `ready` | its kind is here and its config reads |
| `loading` | its object is still being read |
| `configInvalid` | `metadata.auth` lacks something its kind needs; the message says what |
| `kindMissing` | its type is an auth type, and no kind of the page answers for it (the package is not imported) |
| `missing` | no such object, or not an auth provider |

## Sessions

```text
signedOut ── signInOpen: the dialog of the kind ──► signedIn ── the kind refuses a refresh ──► expired
    ▲                                                  │                                          │
    └──────────────── signOut ─────────────────────────┴────────── signInOpen ◄───────────────────┘
```

- **Signing in is asked by a person, never by the layer.** A consumer that gets "not signed in" says so where it is shown, with a **Sign in** button; the dialog opens on a click. So a page does not throw a dialog at a reader who only reads.
- **Where a session is kept** is chosen at sign-in: this browser (`localStorage`: still signed in after a restart) or this tab (`sessionStorage`). It is read back the first time the provider is asked for.
- **One session of an identity provider.** A session is a session *of an identity provider*, not of the object that names it. A kind says what that is (`sessionKeyGet({ config })`: for `cognito`, the user pool and the app client), and the browser keeps the session by it. So two providers that name the same identity provider, in two doc pages opened at one address, hold **one** session: a person who signed in at the way in of a deployed product is signed in at the pages of the product, and signing out at one ends it at all. A kind that says nothing keeps a session by its provider object, as before; a session kept that way is still found.
- **A session ends** when the person signs out, or when the identity provider refuses to refresh it (revoked, too old, the account disabled). Consumers are told (`sessionEndListen`), and drop what they kept for the person: the storage layer drops its cache of that person.
- **Another person signing in** on the same provider ends the session before, for the consumers, the same way.

## Accounts and roles

Accounts and roles are terms of the layer, not of one identity provider, so a component can be written against them whatever kind stands behind:

```text
an auth provider (frontend:{id})
  accounts                      what people sign in with; kept by the identity provider
    an account                    subject, user name, name, email
      roleList                    the roles it holds: [ "account-admin", "doc-storage", … ]
  the session it holds          one account signed in, in this browser
    sessionRoleHas(ref, role)     whether that account holds a role
```

- **An account admin is an account like any other**, marked with the role `account-admin` (`AUTH_ROLE_ACCOUNT_ADMIN`). It is kept where every account is kept, signs in through the same dialog of the same provider, with whatever the kind asks of it on top (a second factor), and a provider may have several.
- **An account console is a component that needs such a session.** It is a mode of the auth provider object, embedded in a document like any block, and works with the session that object holds: with the session of an account admin it shows the accounts, and with none, or with the session of another account, it says that it needs one and offers to sign in. The console and the sign-in know nothing of each other: one holds a session, the other asks whether it has the role.
- **A role on the page is for what is shown, never a permission.** `sessionRoleHas` reads what the session says of its account, so a page does not send a request that can only be refused. The backend behind the provider checks every request again, by its own rules: the account service of the kind `cognito` asks for the role and a second factor ([its contract](../package/aws-utils/doc/auth-contract.md#for-an-account-admin)).
- **A session says the roles its account had when its credential was made.** A role given later is not in it, and a reload of the page does not change that: the session is kept by the browser and read back as it was. So the layer makes a credential anew when one is asked for with `isFresh`, and whoever depends on a role asks that way at the moment it matters: a storage point that was refused asks once and sends the request again when the session then says something else; an account console asks before it says that the account is no admin; a console that changed the account signed in calls `sessionRefresh`. A person can ask too (**Read again** of the session view, **Refresh** of a partition). Nobody has to sign in again for a role.
- **Other roles are the provider's own names.** What `doc-storage` grants is said by the service that asks for it; the layer only carries the name.
- **What one account is given by itself is not a role.** A backend may keep, with an account, things only that account was given (how many instances of a template it may hold): they are the backend's to keep and its services' to read, and a page asks the service concerned what holds, never the session (for the kind `cognito`: [an allowance of an account](../package/aws-utils/doc/auth-contract.md#an-allowance-of-an-account)).

## Signing in

The dialog is the page's (`DocAuthPopup`, framed like every dialog: moved, resized, closed by its button and by Escape); what is inside is the kind's component, drawing the kind's own state (a model the layer holds while the dialog is open). The shared pieces of a form (`comp-doc/auth/DocAuth.css`: a field, the row of buttons, the place of a message that keeps its height, the row of links, a button for another way in) are the page's, so every kind looks like the page.

**The same form stands inline** where a place of the page *is* the way in (the landing of a portal): `AuthSignInPanel { providerRef, intent?, reason? }` draws the component of the kind over a state of its own, in the page instead of over it, and shows nothing once the person is signed in. The page exports it (`@wwf971/react-doc`). The rule that signing in is asked by a person still holds: a place that shows the form is a place the person came to for it.

## Registering

**Registering is a step of the sign-in form, and the kind's own.** The layer has no form of its own to make an account: an identity provider that lets a person register does so in the same form it signs people in with, as one more step (an email, a password; then "open the link of the email"), and so does a second way in (a button for another identity provider). What the layer adds is the **intent** a form opens with:

```text
signInOpen(ref, { intent: 'signUp' })             the dialog, opened at the step that registers
<AuthSignInPanel providerRef intent="signUp" />   the same, inline
<AuthSignInPanel providerRef intent="signUp" policy="cv" />       registering under a named policy
<AuthSignInPanel providerRef isSignUpOffered={false} />           a place where nobody registers
```

- **The place a form stands at may say under which sign-up policy a person registers there** (`policy`: a name the backend of the kind knows; none: its general one), and that nobody registers there at all (`isSignUpOffered: false`). The layer hands both to the kind, and knows nothing of what a policy is: a page of an application registers its people under a policy of its own, so that they are given what that application needs and nothing else ([named policies](../backend_remote/config/doc/README.md#named-policies)).
- **An account signed in may take what a policy gives**: `policyTake(ref, policy)` asks the backend of the kind (`policyTake` of the kind), then makes the credential anew, so what was given (roles) is in it. For a place a person may use only with them, asked once the place refused: the [way in of a product](../backend_remote/product/doc/README.md#ways-in). A kind without sign-up policies answers `-3`.

- **The place may also say the ways a person signs in by there** (`wayList`: `password`, `emailCode`, `google`; none: every way the provider has). The layer hands it to the kind with the rest; it is what the [step-up](#a-second-factor-asked-of-a-session) passes when an app refused the way a session began.
- **Whether a person may register is the backend's to say**, never the page's: the kind asks what is offered (for `cognito`, the status of its account service) and shows the steps that are; a form opened to register where nobody may says so and offers what is left (signing in, asking for an account).
- **An account that registered is an account like any other** to the layer: an identity with the roles its backend gave it. What it may then use is decided where it is used ([Accounts and roles](#accounts-and-roles)).

## Coming back to the page

Two ways of signing in take a person **away from the page and back**: the link of an email that confirms an address, and another identity provider that signs people in on its own page (Google). In both the page is opened anew, with an address that carries something for an auth kind. The layer takes it once, at its start:

<!--renderComp=DiagramText-->
```text
the page opens with an address
  -> every kind is asked: returnRead({ url })          before any provider is known
       one answers: what the address carries for it
  -> its parameters are taken off the address          a reload does not take them again
  -> once a provider of that kind is ready:
       returnTake({ provider, data })                  -3: not this provider's, the next is asked
         -> session   the person is signed in          signInDone
         -> notice    what is left to say              "your address is confirmed: sign in"
         -> url       where the person left the page   opened again, when it is another address
  -> a notice is said by a sign-in form of the provider:
       one standing in the page (AuthSignInPanel)      it says it
       none                                            the dialog opens with it
```

- **What comes back is the kind's own**: the layer knows no link and no protocol, only that a kind reads an address and answers a session or a notice. `returnState` says how it goes (`waiting`, `working`, `done`, `failed`), for a place that wants to say "one moment".
- **A notice outlives a reload.** When the person is sent back to the address they left the page at, the notice is kept by the tab over that reload and said after it.
- **A page that is left must be one the identity provider sends people back to**: an address registered with it. So a kind that signs in this way works from the pages its deployment lists, where a form inside the page works from any origin.

## A session of a link

A person signed in may let **somebody else use an app as them**, without that person registering: they issue an **account link**, an address for one app, which opens it as their account to anyone holding it, to read only or to read and change ([account links](../backend_remote/account-link/doc/README.md)). What the page holds after it opened one is **a session of a link**: a session of the account, which says the link beside it.

<!--renderComp=DiagramText-->
```text
the page opens with ?auth={kind}.link&token=…     taken off the address like any return
  -> the kind asks who keeps the accounts what the link opens
  -> signInDone: a session of the account, of a link
       identity   who the page acts as: userId, userName, name, roleList
                  link: { linkId, permission: read | edit, app, timeExpire }
       credential { token, tokenType: "Link", pathPrefix: "/l" }
       kept       by the tab alone
```

- **It is told from a person's session by `identity.link`**, and by nothing else: every consumer asks for a credential as before, and gets one.
- **A credential says how its request is sent.** Whoever builds a request sends `Authorization: {tokenType} {token}` to `{url}{pathPrefix}{route}` (`Bearer` and nothing, when a credential says neither). So the credential of a link asks a service at its link door without the consumer knowing more, and a service that opens no such door has no such path.
- **It is the tab's alone.** It is written where no other tab reads it (`sessionStorage`), under a name of its own, and nothing of it is ever written to `localStorage`. A tab that holds one uses it while it lasts, also when the same browser keeps a person signed in.
- **It never replaces a person signed in.** Taking a link signs nobody out and changes nothing the browser keeps of a person. **Leave** of the account control forgets the link in that tab, and the tab is whoever was signed in before; the other tabs never saw it.
- **Nothing of the account itself is reached with it.** A link takes no sign-up policy (`policyTake`: `-8`), issues no link (`linkApiGet`: none), and a kind offers nothing of the account for it: no Account…, no password, no second factor.
- **A link that works no more ends it.** A backend that refuses a link as revoked, past its end or removed (`-7` with the reason `linkRevoked`, `linkExpired` or `linkUnknown`, and nothing else) is handed to the layer by whoever sent the request (`linkRefusalTake`), and so is a link past its end by the clock when its credential is next asked. The session is then `expired` with the message **The link works no more**, consumers are told as when a session ends, and the tab keeps nothing of it. A person asked to sign in after that is first whoever was signed in before the link.

**A page asks what the person may do**, and every part that writes follows it:

```text
sessionAccessGet(ref)     full    a person signed in
                          edit    whoever holds a link that reads and changes
                          read    whoever holds a link that only reads
                          none    nobody
sessionLinkGet(ref)       the link the tab uses the account through, or null
```

- **Where a link only reads, nothing is written.** A partition of a frontend object kept at a storage point of that provider says why it cannot be written (`partitionWriteUnavailableReasonGet`: **This link only reads**), and the page asks its point for nothing that changes it, so every component that writes through an object is off with its reason. An app shows what it has without its ways to change it; a control that stays visible is greyed and says why.
- **No link changes the partitions of an account.** A partition is brought back from its deletion, renamed, removed and moved to another storage point by a person signed in alone, whatever a link gives: the page asks its point for none of that through a link (`partitionChangeUnavailableReasonGet`: **A link does not change the partitions of the account**), and a control that stays visible is greyed with it. A link that reads and changes still makes a partition by its first write, and writes its items.
- **What a service refuses a link with is the answer, said in words.** Nothing is asked again with a credential made anew (a link has none to make: its token is all it is). The reasons of a link are said as the page says them: *This link only reads*, *This link does not open that* (with what the service named: which thing, which space), *The account of this link may not use this service*, *This service takes no links*. A service that opens no door for links answers a `-7` that says no reason: it is the refusal of that one service, and never ends the link.
- **This is for what a page shows, never a permission**, as with a role: the service refuses what a page lets through all the same.
- **A component finds the provider it asks about** where its data is: `partitionProviderRefGet(partition)` of a mode's object (the provider of the storage point of a partition), `serviceStore.providerRefOfTargetGet(target)` (the provider of the backend a call of a service goes to). `useAuthSessionAccess(providerRef)` of `@wwf971/react-doc` answers `{ access, link, isReadOnly, isPending }` in a component.

**The owner's side** is the layer's too, so an app names no kind:

```text
linkApiGet(ref, app)                         the link api of the accounts of a provider for one app, asked as the
                                             person signed in; null where there is none (the kind brings no links,
                                             the provider names nothing that keeps them, nobody is signed in, or
                                             the tab itself uses a link)
linkUrlBuild(ref, link, { pageUrl, gate })   the address of a link, from where the owner's page is opened; gate:
                                             the target the page is served as where people enter it by a way in
```

The link api is the one the package [public-link](../package/public-link/doc/README.md#the-contract) manages links with: a page hands it to a `PublicLinkStore` with the target `{ app }`, and builds each address with `linkUrlBuild`.

## A second factor asked of a session

A backend may ask more of a session than who it is: **how it began** (its way: a password, a code sent to the address, another identity provider) and **which second factor it passed** (the code of an authenticator app, a code sent to the address on top of the password). An app asks it of the session that reaches its data, a rule of a service of the roles it serves, an account admin of one account ([what an app asks](../backend_remote/config/doc/README.md#apps)). A request that does not meet it is refused with one of four reasons, the same at every service:

<!--renderComp=DiagramText-->
```text
-7 wayNotAllowed       the session began a way not let in here      sign in again, one of the ways let in
-7 mfaStepUpRequired   a factor the session can pass now            a code, and the session goes on
-7 mfaSignInRequired   only signing in again passes it              sign in again (the factor is asked there)
-8 mfaSetupRequired    the account has nothing it could pass        set one up, then its code
```

<!--renderComp=DiagramText-->
```text
whoever sent the request                 the auth layer                      the kind of the provider
  a refusal of the level ────────────►  levelRefusalTake(ref, result)  ──►  stepUpModelCreate: what passes it
                                          the step-up dialog of the page      a code of an app, a code by email,
                                                                              an app set up, a sign-in again
  true: sent once more  ◄────────────   passed (stepUpDone)            ◄──  new tokens: sessionReplace
  false: the refusal is the answer      turned away (stepUpClose)
```

- **Whoever sent the request hands the refusal on**, as it hands on the refusal of a link (`linkRefusalTake`): the storage layer at every call of a point and for the ticket of its notification channel (a channel refused so is opened anew once the session passed it), the service backends of the page at every call, the link api of the accounts (`linkApiCreate` is handed `levelRefusalTake`), the client of every console of the remote backend, the way in of a product. The layer reads the four reasons (`lib/doc-auth-level.js`) and nothing else: a role an account lacks is not passed by a code.
- **Passed, the request is sent once more.** A refused request did nothing, so sending it again is safe; it is sent once, and a second refusal is the answer.
- **The step-up opens by itself, once per session and refusal.** Reaching data of an app is what the person was doing, so the dialog opens when the refusal comes, wherever the request was sent from, and the requests refused meanwhile wait for the one dialog. A person who closes it is not asked the same again by that session (a page reading in the background asks nothing twice): the place that shows the refusal offers it with a button (`isAsked`), with the words of `authLevelRefusalTextGet` and `authLevelActionLabelGet`.
- **The step-up keeps the person signed in.** What it asks is added to the session: a code checked by a backend marks the session there, and a factor the identity provider asks itself makes new tokens, a session of its own, which the kind gives the layer (`sessionReplace`: the same person only; the session before is ended at the provider). Only `mfaSignInRequired` and `wayNotAllowed` sign in again, through the sign-in dialog of the page, offering the ways let in.
- **A link never steps up.** A session of a link is let in as it was issued, or refused in the words of a link (`linkMfaRequired`); the layer answers `false` for it at once.
- **What passes what is the kind's.** The layer knows the four reasons; which code a provider asks, and how a factor is set up, is its kind's (for `cognito`: the authenticator for apps of its account service, a code by email through the pool, [its contract](../package/aws-utils/doc/auth-contract.md#what-an-app-asks)).

## Who is signed in

`AuthSessionLine` is the one control that says who is signed in to a provider and changes it: the `AccountMenu` of react-comp-misc in the look of the page (`css/account.css`). Signed in, a button with the initial and the name opens a menu: who it is, **Account…** (the kind's `accountMode`, the mode of the provider where a person sees and changes their account, in a dialog), **Sign out**; nobody signed in, the same button reads **Sign in** (**Sign in again** for a session that ended). The two states take the same place, so a bar does not move. It is shown wherever a session matters: the bar of a portal or a console, a storage point in the Asset service tab, the modes of a provider (the account mode itself offers no Account…: `isAccountOffered={false}`). A tab that uses an account through a link shows the name of that account with a quiet tag, **Shared link** (**Shared link · read only** where the link only reads), and its menu offers one thing: **Leave**, which stops using the link in that tab. The package exports it (`@wwf971/react-doc`), so a component of any package shows a session the same way.

## Another identity provider

The layer is the seam at which an identity provider is replaced, on the page: nothing above it (a storage point, a console of the remote backend, the management center) names one. A second provider (Clerk, Auth0, a server of one's own) is **a second auth kind**, brought by a package:

<!--renderComp=DiagramText-->
```text
a package                           what it brings
  auth-kind.yaml                      the kind, and the type of its providers
  type.yaml                           that type: an object whose entry names the provider's
                                      own values in metadata.auth (a publishable key, a domain)
  the module of the kind              configRead, sessionCheck, credentialGet, signOut,
                                      signInModelCreate + SignInComp (its own form, or the
                                      mount of the provider's component), returnRead +
                                      returnTake when it signs in on a page of its own
  the modes of the type               who is signed in, what a person does with their account

a doc page                          one object of that type; whatever named the old provider
                                    (a storage point, a service object, a center) names it
```

What a kind has to hand out is small, and is all a consumer sees:

| the layer needs | which a consumer uses for |
| --- | --- |
| `identity`: `subject`, `userName`, `name`, `email`, `roleList` | showing who is signed in; showing what the roles open (`sessionRoleHas`) |
| a credential: a token a backend can check by itself (a signed JWT) | `Authorization: Bearer {token}` of every request |
| a credential made anew on request (`isFresh`) | roles given since the session began |

- **Roles are the provider's to keep, the layer's to carry.** `cognito` keeps them as groups of a user pool; another kind maps what its provider has (a role of an organization, a claim it was told to add) into `identity.roleList` under the same names, and a backend reads them from the token the same way round.
- **What does not move is the user.** A backend keys its data by a user id of its own, which an identity of any provider is bound to: a person who signs in with a second provider is the same user, and no data moves. That is the backend's side of the same seam (for the AWS backends: `@aws_oa/_0_auth_cognito/auth_cognito_impl.md#another-identity-provider`).
- **Two providers at once** are two objects, and two sessions to the page ([what is left](#what-is-left-for-later)): one identity provider that federates others (a user pool with Google behind it) is one object, one session, and the simpler shape.

## Credentials for consumers

```text
credentialGet(ref, { consumer: { kind, id, label } })
  -> the provider is not ready                      -1, with its message
  -> nobody signed in, or the session expired       -7: the consumer says so, a person decides to sign in
  -> else the kind answers a token good now
       -> it refreshed: the layer keeps the new tokens
       -> it says the session ended (-7): the session is expired from now on
  -> { code: 0, message, data: { token, tokenType, timeExpire, pathPrefix? } }
```

Every answer of the layer and of a kind has the one shape of the project, `{ code, message, data }`, and nothing else at its top level: what a kind has to say beside the credential travels inside `data`.

- **Several consumers asking at once share one refresh**: the call in progress is the answer of all of them.
- **A consumer is named**, and the layer keeps who asked (`consumerListGet`), which a mode of the provider shows as "used by".
- **Every consumer of the page may ask every session today.** The consumer is passed so that a policy has what it needs without changing a caller ([what is left](#what-is-left-for-later)).

## The apis of the layer

`DocAuthStore` (`stores.authStore`, `useDocStores().authStore` in a component):

```text
kindList, providerList, providerGet(ref)
sessionGet(ref)                      { status: signedOut | signedIn | expired, identity, timeExpire, keep }
isSignedIn(ref)
sessionRoleHas(ref, role)            whether the account signed in holds a role (AUTH_ROLE_ACCOUNT_ADMIN: "account-admin")
sessionAccessGet(ref)                what the person may do: full | edit | read | none (a session of a link: edit, read)
sessionLinkGet(ref)                  the link the tab uses the account through: { linkId, permission, app, timeExpire } | null
linkRefusalTake(ref, result)         what a backend answered a request of a link, handed on: a link revoked or ended
                                     ends its session; true when it did
linkApiGet(ref, app)                 the link api of the accounts of a provider for one app, for the person signed in | null
linkUrlBuild(ref, link, { pageUrl?, gate? })
                                     the address a holder of a link opens
signInOpen(ref, { reason?, intent?, policy?, isSignUpOffered?, wayList? })
                                     Promise<boolean>: true once signed in, false when the dialog was closed;
                                     intent 'signUp': opened to register, where the kind offers it;
                                     policy: the sign-up policy a person registers under there, by its name;
                                     isSignUpOffered false: nobody registers there;
                                     wayList: the ways a person signs in by there ([]: any)
signInModelCreate(ref, { intent?, policy?, isSignUpOffered?, wayList? })
                                     the state of a sign-in form of a provider, for a form standing inline
policyTake(ref, policy)              Promise<{ code, message, data }>: the account signed in takes what a
                                     named sign-up policy of its backend gives; its credential is made anew after
levelRefusalTake(ref, result, { isAsked?, reason? })
                                     Promise<boolean>: a refusal of the level of the session handed on; the
                                     step-up of the kind asks the person; true once passed (send the request
                                     again, once). isAsked: asked even when turned away before; reason: why
stepUp, stepUpDone(ref), stepUpClose()
                                     the step-up dialog open now; the kind says it passed; the person turned it away
sessionReplace(ref, { data, identity?, timeExpire? })
                                     the session of the same person made anew by its kind (a step-up gave new tokens)
returnState                          a return to the page being taken: { status, kindId, providerRef, message }
noticeByRef, noticeTake(ref)         what a return left for the sign-in form of a provider, taken once
signOut(ref)
credentialGet(ref, { consumer, isFresh? })
                                     Promise<{ code, message, data: { token, tokenType, timeExpire, pathPrefix? } }>
                                     isFresh: made anew now (at most every few seconds), so it says the account as it is
sessionRefresh(ref)                  the session read anew from the identity provider: its credential and its roles
identitySet(ref, patch)              what a backend told of the person: its user id, a name
consumerListGet(ref)                 who asked this session for a credential
sessionEndListen(listener)           told when a session ended
dialog, dialogClose()                the sign-in dialog open now
```

## Files

```text
frontend/plugin/doc-auth-config.ts        the auth kinds the packages declare (auth-kind.yaml), their problems
frontend/plugin/doc-source.ts             config.authDeclared; docAuthKindList of the virtual module: the modules of the kinds
frontend/src/store/DocAuthStore.ts        the layer: providers, sessions, the dialog, credentials
frontend/src/DocPageMdx.jsx               data.authKindList -> authStore; DocAuthPopup mounted
comp-doc/auth/DocAuthPopup.jsx            the sign-in dialog of the page, and the step-up dialog beside it
frontend/src/lib/doc-auth-level.js        a refusal of the level of a session: read, told apart, said in words
comp-doc/auth/AuthSignInPanel.jsx         the same form standing inline in the page
comp-doc/auth/AuthSessionLine.jsx         who is signed in to a provider: Sign in, or the account's menu (Account…, Sign out);
                                          for a session of a link: the account, the tag Shared link, Leave
frontend/src/css/account.css              its look: the AccountMenu of react-comp-misc as the page draws it
comp-doc/auth/DocAuth.css                 the dialog, the session line, the pieces of a form a kind draws with
package/aws-utils/auth-kind.yaml          the kind cognito
package/aws-utils/comp-mdx/auth/          its code, its dialog, the modes of its providers
```

## What is left for later

In [TODO](doc_page_impl_TODO.md#auth): a policy of which consumer may use which session, a sign-in in a window of its own that leaves the page open (a return is taken in the same tab today), one person signed in to several providers seen as one, and sessions kept in step across the tabs of a browser.
