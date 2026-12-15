<!-- The shared config of a deployment of the remote backend of react-doc: what its services are told alike (who may register, at the management center and at each application, and what a new account is given; who each service serves and with which second factor), as sections a deployment writes in one place and every service reads while it runs. This document is the source of truth of what a section means; it names no platform. Parent document: @react-doc/backend_remote/README.md. Its design on AWS: ../../aws/remote-config-aws.md; the backend: @aws_oa/_doc_page_config. -->

# The Shared Config of a Backend

The subsystems of the [remote backend](../../README.md) know nothing of each other, and still a deployment has things to say that concern several of them at once: who may make an account, what a new account may use, which role opens which service, where a second factor is asked. Said in each service, the same decision is written three times and drifts. The **shared config** is where a deployment says such a thing once.

<!--renderComp=DiagramText-->
```text
the deployment (one place, files)          the services, while they run
┌──────────────────────────────┐
│ section signUp               │ ───────►  the account service: may this
│   mode, wayList, allowList,  │           address register? what is a new
│   accountCountMax, roleList  │           account given?
├──────────────────────────────┤
│ section access               │ ───────►  the code service  ┐ which role
│   serviceByName:             │ ───────►  the vault service ├ is served,
│     code, vault, deploy      │ ───────►  the deploy service┘ with MFA?
└──────────────────────────────┘
        │ written by whoever runs the backend
        ▼ a revision each time; the one before is kept
```

## The concepts

- **A section** is one mapping with a name, about one question (`signUp`, `access`). A service reads the sections it has a use for, and no other.
- **The truth is in one place**, which whoever runs the backend writes (on AWS: files of one sub-project, written into a table by its script). No page writes it, and no service does.
- **A service reads a section while it runs**, not when it is deployed: a change holds everywhere within about a minute, and no service is deployed again for it.
- **A section is a layer over a default.** Every service has, in its own config, what it does when the deployment says nothing: a service is deployed alone, without a shared config, and works. Where the shared config has the section and names the service, that is what holds.
- **A revision** is one written state of a section. Each write makes a new one, with its time and who wrote it, and the ones before are kept: what a deployment decided, and when, can be read back.
- **A section that does not read is never applied.** It is checked before it is written (a rule without a role, a mode that is none, a key that is none are refused, and the sections stay as they were). A service that still meets one it cannot read answers a failure: it never guesses who it serves.

## Access

**Who each service serves.** The section says it per service and per **level**, as rules:

```yaml
access:
  serviceByName:
    code:
      use:
        - { role: doc-page-manage, isMfaRequired: true }
    vault:
      use:
        - { role: doc-page-user }
        - { role: doc-page-manage, isMfaRequired: true }
    deploy:
      use:
        - { role: doc-page-user }
        - { role: doc-page-manage, isMfaRequired: true }
      system:
        - { role: doc-page-manage, isMfaRequired: true }
```

| level | is about |
| --- | --- |
| `use` | what an account does with its own things: every route of a service |
| `system` | what changes something every account shares (a domain, an address of the backend itself). Left out: the rules of `use` |

**A rule** is `{ role, isMfaRequired }`: a [role](../../../main/doc_page_impl_auth.md#accounts-and-roles) an account holds (`""`: any account), and whether this role opens the level only to a session that passed a second factor (MFA).

<!--renderComp=DiagramText-->
```text
a request, at a level of a service
  -> the roles of the account are those of no rule          -8  roleRequired
                                                            (data: role, roleList, level)
  -> the account is disabled                                -8  accountDisabled
  -> EVERY rule the account satisfies by its role asks MFA,
     and its session did not pass it:
       no second factor set up                              -8  mfaSetupRequired
       the session began before it had one, or was signed
       in by another identity provider                      -7  mfaSignInRequired
  -> else served
```

- **One rule is enough.** An account that holds the roles of several rules is asked MFA only when every one of them asks it. So a rule without MFA serves its role as it is, and a rule with MFA says: *this* role opens the level only with a second factor. Above, an account that registered (`doc-page-user`) keeps vaults without an authenticator app; whoever runs the backend (`doc-page-manage`) is served there with one; the code service serves the second only.
- **The more a role reaches, the more it is asked.** That is what the rules are for: the second factor follows the role, per service and level, and a deployment that wants it everywhere says so in every rule.
- **An account an admin requires MFA of is asked it everywhere**, whatever the rules say ([the auth contract](../../../package/aws-utils/doc/auth-contract.md#an-account-that-must-use-mfa)): that requirement is of the account, the rules are of the services.
- **A session another identity provider signed in never passed our second factor** (the provider is trusted with its own, and we are not told). Where MFA is asked, such a session is answered `mfaSignInRequired`: the person signs in with the password and the code.
- **A service says its rules** in `GET /status` (`access: { use: [rule], system: [rule] }`), as they hold now, so a page shows who is served without knowing the shared config. The page only shows; the service decides at every request.
- **A role is a name.** The section names roles; that they exist where accounts are kept (on AWS: groups of the user pool) is the deployment's to see to.

### Apps

**What an app asks of a session, and which data is the app's.** A rule of a service says who the service serves; an **app** (a product, an application whose people sign in at its page) may ask more of the session that reaches **its data**, wherever that data is kept: that it began a certain way, and that it passed a second factor. The section says it per app, beside the services:

```yaml
access:
  serviceByName: { … }
  appByName:
    cv:
      isMfaRequired: true
      factorList: [authenticator, emailCode]   # what counts as the second factor (left out: authenticator)
      wayList: [password, google]              # how the session may have begun (left out: any)
      data:
        typeList: [cv.*]                       # objects of these types (cv.*: every type of the package cv)
        docPageList: [cv]                      # what the doc page names itself with at the services
    map-styles:
      wayList: [password, emailCode, google]
      data:
        spaceList: [map-styles]                # storage spaces that are the app's whole
    ela:
      isMfaRequired: true
      data:
        typeList: [course, "zettel:*"]         # objects an object space keeps, by the name of their type
        templateList: [ela]                    # templates of the backend service subsystem
```

| key | says |
| --- | --- |
| `wayList` | the ways a session may have begun to reach the app's data: `password`, `emailCode` (a code sent to the address, no password), `google`. Left out: any |
| `isMfaRequired` | the session must have passed a second factor of `factorList` |
| `factorList` | what counts: `authenticator` (the code of an authenticator app: the one asked at every sign-in, or the one kept for the apps that ask it), `emailCode` (a code sent to the address, on top of the password). Left out: `authenticator` |
| `data.typeList` | types of objects: a type (`cv.jp`), or the beginning of types and `*` (`cv.*`: every type of the package cv; `zettel:*`): the storage partitions of frontend objects of them (by their type), the objects an object space keeps (by the name of their type), what an index found in them |
| `data.spaceList` | storage spaces, by their key, that are the app's whole |
| `data.templateList` | templates of the [backend service subsystem](../../service/doc/README.md): their instances, and every call to them |
| `data.docPageList` | the key a doc page names itself with at the services: the conversations and prompts filed under it, and the account links of it |

<!--renderComp=DiagramText-->
```text
a request reaches data of the app cv (a partition of a cv.jp object, at the storage service)
  -> the rules of the service, as above                      (roleRequired, accountDisabled, …)
  -> the session began a way cv does not let in              -7  wayNotAllowed
                                                             (data: wayList, way, app)
  -> cv asks a second factor, and the session passed none of factorList:
       it can pass one now (a code)                          -7  mfaStepUpRequired
       only signing in again passes it                       -7  mfaSignInRequired
       the account has nothing it could pass                 -8  mfaSetupRequired
                                                             (data: factorList, way, isAuthenticatorSet,
                                                              isAuthenticatorAtSignIn, app)
  -> else served

a link, a key, the token of a way in reaches it
  -> the session that made it met what cv asks, at that time  served
  -> else                                                     -8  linkMfaRequired | keyMfaRequired (data: app)
another service asks it for the account (its peer door)
  -> by the level of the session or link it works for, handed over with the request
  -> none handed over                                         -8  levelRequired (between services only)
```

- **The requirement follows the data, not the page.** A session that reached the data of an app through another app's page, or through no page, is asked the same. So an app that asks MFA is not opened by a session of another app that asked none.
- **Data is the app's by what it already is**: its type, the key of its space, the template it is an instance of. Nothing new is written on the data, and nothing is moved; what the section says holds at the next request.
- **Data of no app asks nothing more than the service.** A type, a space, a template no app names is served by the rules of the service alone.
- **One app per piece of data**: the first app in the order of the section that names it.
- **Stepping up keeps the session.** A session that is asked a factor it can pass now is not signed out: the page asks the code and sends the request again ([the auth contract](../../../package/aws-utils/doc/auth-contract.md#what-an-app-asks)).
- **Who decides is the deployment**, as for the rules of the services: an app says nothing of what it asks. Its [product](../../product/doc/README.md) names the app (`app` of its spec) so that its way in asks the same.
- **What the services do with it**: the storage service asks it of a partition of an app's type and of a space of an app; the backend service subsystem of an instance of an app's template, and it hands the level of the session to the providers, which ask it of an object of an app's type and of a conversation of an app's doc page; the deployment service at the way in of a product of the app; the share service of a link to a canvas of an app's type. A link, a key, the token of a way in is served where the session that made it would have been.

## SignUp

**Who may make an account by themselves, in which way, and what it is given.**

```yaml
signUp:
  mode: allowList            # closed | allowList | open
  wayList: [password, google]
  allowList:
    - someone@example.com    # one address
    - "@example.org"         # every address of a domain
  accountCountMax: 200       # mode open: how many accounts may have registered; 0: no cap
  roleList: [doc-page-user]  # what an account that registered is given
  policyByName: {}           # named policies, one per application (below)
```

| mode | who registers |
| --- | --- |
| `closed` | nobody. Accounts are issued by an account admin, and a person may ask for one where the deployment takes requests. What a deployment that says nothing is |
| `allowList` | an address on `allowList`. Every other one is refused before anything is made or sent |
| `open` | anybody, until `accountCountMax` accounts have registered |

| way | a person registers with |
| --- | --- |
| `password` | an email and a password, confirmed by a link sent to the email |
| `google` | a Google account, where the identity provider of the deployment federates Google. A way the deployment has not is not offered, whatever the section says |
| `emailCode` | an email and no password, confirmed by a link sent to the email; the person then signs in with a code sent to the email each time. Offered where the identity provider of the deployment signs people in by such a code |

- **The policy is applied where an account is made**, by whoever keeps accounts (the account service of the identity provider), **before** an account exists or an email leaves. A page only reads what is offered (`signUp` of the status of the account service: `mode`, `wayList`) to show the right buttons; a registration sent past the page is refused the same way, with a reason a page reads (`notOffered`, `wayNotOffered`, `notListed`, `full`).
- **`roleList` is what makes a new account useful**: with the rules of [Access](#access) it says what a person can do the moment they have confirmed their address. The two sections are read together, and changed together.
- **A person who has an account is not registering.** Signing in a second way (Google, for an account made with a password of the same address) is binding an identity to the same account, and is not the policy's to refuse ([one person, one account](../../../package/aws-utils/doc/auth-contract.md#one-person-one-account)).
- **The cap is a bound, not a count to rely on**: it is kept by counting registrations as they are confirmed, and two at the same moment may both pass.

### Named policies

The policy above is **the general one**: what a page registers a person under when it names none (the management center). A page of an application, a [way in of a product](../../product/doc/README.md#ways-in), names another:

```yaml
signUp:
  mode: allowList                # the general policy: the management center
  roleList: [doc-page-user]
  policyByName:
    cv:                          # the people of one application
      mode: open
      wayList: [password, google]
      accountCountMax: 500       # mode open: how many accounts may have taken it
      roleList: [product-cv, doc-storage]
```

<!--renderComp=DiagramText-->
```text
a person registers at a page that names the policy cv
  -> the policy cv decides (its mode, its list, its cap)     before an account is made
  -> the address is confirmed: the account exists, with NO role
     (nothing of the general policy: it is no account of the management center)
  -> signed in at that page, the account TAKES the policy:
     the roles of cv are given, when cv lets its address in
a person who had an account signs in at that page
  -> takes the policy the same way: nobody registers twice
```

- **A named policy is a whole policy of its own**: the keys of the general one, and nothing taken over from it. A page says which one by its name; a name the deployment has not refuses (`policyUnknown`).
- **Registering makes the account; taking the policy gives what it gives.** The two are kept apart so that an account that existed before (one of the management center, one of another application) gets the roles of an application the same way a new one does: signed in, at the page of that application, by one request to whoever keeps accounts. The address of the account, the mode and the cap decide; the way it signed in by is not asked.
- **A registration is given what the policy it was made under gives, and nothing else.** An address the general policy lists too, registering at the page of an application, becomes no account of the management center.
- **`roleList` of a named policy is everything its accounts start with**: the role that is the [permission of the product](../../product/doc/README.md#the-concepts), and every role the pages of the product need of other services (the one the storage service asks for).
- **What a named policy offers is said, never who it lists**: the status of the account service answers `signUp.policyByName: { name: { mode, wayList } }`, so a page shows the right steps. A service that has a use for the roles a policy gives (the [check of a product](../../deploy/doc/remote-deploy-contract.md#the-check-of-a-product)) reads the section itself.
- **A sign-in through another identity provider carries no word of the page**: the first one of an address is let in when the general policy or any named one lets it register that way, and is given nothing until it takes a policy.

## What a backend has to do

A backend on a platform (the design on AWS: [`remote-config-aws.md`](../../aws/remote-config-aws.md)):

1. keeps the sections where every service of the deployment can read them, with their revisions;
2. gives whoever runs the backend one way to write them, which checks a section before it writes it;
3. has each service read its section while it runs, kept for a short time, with the default of the service's own config below it.

## A section to come

A new thing several services must be told alike is a new section: its meaning written here, a reader where it is checked before it is written, and a reader in whichever service uses it. Candidates are in [what is left](#what-is-left-for-later).

## What is left for later

- **Writing a section from a page.** An account admin changing the allow list in a console, as a second writer beside the files: the revisions already say who wrote each. Until then the files are the one truth, and the script the one writer.
- **Limits per role.** How many vaults, how much space an account may hold is said by each service for every account alike (`limit` of its status). A section giving a role its own limits would make of a role a plan.
- **A section of the backend's own addresses** (where each service is reached), which the page of a management center reads today from what the backends recorded when they were made.
