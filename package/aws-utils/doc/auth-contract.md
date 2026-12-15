<!-- The contract of the auth kind cognito: what an auth provider object declares, how the page signs a person in and registers one without leaving the page, how a person signs in through another identity provider the user pool federates (Google) and is the same user, and every request of the account service (accounts issued, changed and revoked by an account admin). This document is the source of truth; the AWS backend (aws_oa `_0_auth_cognito`) is written to answer it. Parent document: README.md. The layer it plugs into: @react-doc/main/doc_page_impl_auth.md. -->

# Auth Contract of the Kind `cognito`

An **auth provider** of the kind `cognito` signs a person in against an Amazon Cognito user pool, **inside the page**: a form in a dialog, no redirect and no other window, so it works from any origin, a development server and a static page alike. The session it holds is then given to whoever needs to prove who the person is, such as a storage point of the type [`aws-utils.remote`](storage-contract.md). Beside the user pool stands the **account service**, a small backend through which an **account admin** issues, changes and revokes accounts, a person asks for one, and, where the deployment lets people register, which decides who may.

```text
the page (browser)                                    AWS
  auth provider object  frontend:{id}
    kind cognito, region, userPoolId, clientId ──────► Cognito user pool      who a person is: password, MFA,
    accountApiUrl ─────────────────┐                    (its public json api)  tokens
                                   │                         ▲
  sign-in dialog ──────────────────┼─────────────────────────┘ InitiateAuth, RespondToAuthChallenge, …
  session: access / id / refresh token                       
        │ Authorization: Bearer {access token}
        ├──────────────────────────┴─────────────────► account service         accounts: the user table, groups,
        │                                               API Gateway + Lambda    requests for an account
        └────────────────────────────────────────────► any other service of the same pool (the storage service)
```

## The concepts

- **The user pool** holds the identities: a user name, a password, an email, optionally an authenticator app (MFA), and groups. It is the only place a password is checked.
- **A user** is a person as our services know it: a **user id** of our own in the **user table**, mapped to one or more identities (`cognito#{sub}` now; another identity provider later maps to the same user id). Every service keys its data by the user id, so linking a second identity later does not move any data.
- **A role** says what an account may do, and is kept as a **group** of the user pool: `account-admin` may use the admin routes below, `doc-storage` may use the storage service. A token carries the groups of its user, and the auth layer reads them as the roles of the session ([accounts and roles](../../../main/doc_page_impl_auth.md#accounts-and-roles)). The requests below name them as the pool does: `groupList`.
- **The account admin** is a user like any other, in the group `account-admin`, **who has MFA turned on**; a pool may have several. It manages accounts and nothing else: it is not the root user of the AWS account and holds no AWS credentials. What it can do is exactly what the account service's own role allows on one user pool and one table.
- **A request for an account** is what a person without an account sends; an account admin approves it, which creates the account, or rejects it.
- **Registering** is a person making an account by themselves, where the deployment lets them: with an email and a password, or with an account of another identity provider the pool federates (Google). Who may is decided by the **sign-up policy** of the deployment ([the shared config of a backend](../../../backend_remote/config/doc/README.md#signup)), applied by the account service where the pool asks it, before an account exists. A deployment that says nothing lets nobody register.
- **One person, one account.** The user name of an account a person registers is its email, in lower case; whatever way a person comes in by, it is the account of that address ([below](#one-person-one-account)).

```text
who is who
  AWS root user              owns the AWS account. never used by anything here
  deploy user (IAM)          runs the ensure scripts: creates the pool, the tables, the functions
  account service role (IAM) what the account service runs as: admin calls on ONE user pool, ONE user table
  account admin (a person)   a user of the pool in the group account-admin, with MFA: uses the admin console
  user (a person)            a user of the pool; what it may use is said by its groups
```

## What an auth provider declares

An auth provider is a frontend object of the type `aws-utils.auth-cognito`; what it needs is in the metadata of its entry:

```yaml
# the entry asset of the object
name: My account
type: aws-utils.auth-cognito
metadata:
  auth:
    region: us-east-1
    userPoolId: us-east-1_AbCdEfGhI
    clientId: 1example23456789            # an app client of the pool without a secret
    accountApiUrl: https://abc123.execute-api.us-east-1.amazonaws.com   # optional: the account service
    federated:                            # optional: the identity providers the pool federates
      domain: my-auth.auth.us-east-1.amazoncognito.com     # the hosted domain of the pool
      clientId: 2example34567890          # the app client such a session belongs to
      scopeList: [openid, email, profile, aws.cognito.signin.user.admin]
      providerList:
        - { id: Google, way: google, label: Google }
```

Nothing here is secret: a pool id and a client id are public by design, and a client used from a browser has no secret.

**What the app client must allow** (the ensure script of `_0_auth_cognito` sets it): no client secret; the flows `ALLOW_USER_PASSWORD_AUTH`, `ALLOW_USER_SRP_AUTH`, `ALLOW_USER_AUTH` (a code by email, and a second factor asked of a session later) and `ALLOW_REFRESH_TOKEN_AUTH`; token revocation on; user existence errors hidden; **the address not writable by the client**, so a session cannot point the codes of the address elsewhere (the address is changed by an account admin). A registration sets the address, so a page registers through **a second client** that may write it and signs nobody in (`signUpClientId` of the status: `SignUp`, `ConfirmSignUp`, `ResendConfirmationCode`); a pool without one is registered through `clientId`. **What the pool must allow:** MFA `OPTIONAL` with authenticator apps (TOTP); the sign-in factors `PASSWORD`, and `EMAIL_OTP` where the deployment signs people in by a code sent to the address (the feature plan Essentials); tokens that say how a session was signed in (`amr`, `acr`). Accounts are created by an administrator only, unless the deployment lets people register: then the pool takes registrations, **with the account service as its trigger**, which is what decides each one.

**The federated client** (`federated.clientId`) is a second app client, which signs in through the identity providers it names and in no other way: no password flow, the authorization code flow with the callback addresses the deployment lists. So a token says, by the client it was issued to, how its session began ([below](#signing-in-through-another-identity-provider)).

## Signing in, inside the page

The page calls the public api of Cognito itself (`https://cognito-idp.{region}.amazonaws.com/`, json, CORS allowed for every origin); no code of ours stands between the person's password and Cognito.

```text
sign in (user name, password)
  -> InitiateAuth USER_PASSWORD_AUTH
       -> tokens                                            signed in
       -> challenge NEW_PASSWORD_REQUIRED                   the first sign-in of an issued account:
            -> the dialog asks for a new password             the temporary password is replaced
            -> RespondToAuthChallenge
       -> challenge SOFTWARE_TOKEN_MFA                      the account has MFA:
            -> the dialog asks for the 6 digits               the code of the authenticator app
            -> RespondToAuthChallenge
       -> tokens: access (who, groups; sent to services), id (name, email), refresh (kept to stay signed in)

sign in by a code sent to the address (user name)            where the deployment offers it: emailCode in
  -> InitiateAuth USER_AUTH  PREFERRED_CHALLENGE: EMAIL_OTP      auth.wayList of the status of the account service
       -> challenge EMAIL_OTP                                     the dialog asks the code of the email
            -> RespondToAuthChallenge EMAIL_OTP_CODE -> tokens
       -> challenge SELECT_CHALLENGE with EMAIL_OTP               the pool offers a choice: answered ANSWER: EMAIL_OTP
            -> challenge EMAIL_OTP                                 (the code comes in the next call)
       -> challenge SELECT_CHALLENGE without EMAIL_OTP            the account has its authenticator app asked at
            -> the dialog asks the password instead                every sign-in: the pool lets it in by no code alone
               (USER_PASSWORD_AUTH, then SOFTWARE_TOKEN_MFA)

staying signed in      InitiateAuth REFRESH_TOKEN_AUTH, shortly before the access token expires
signing out            RevokeToken (the refresh token), then the session is dropped from the browser
a forgotten password   ForgotPassword -> a code by email -> ConfirmForgotPassword
a password reset by    InitiateAuth answers PasswordResetRequiredException: the reset sent a code by email already,
an account admin         so the dialog asks for it and a new password at once -> ConfirmForgotPassword
changing the password  ChangePassword (signed in)
turning MFA on         AssociateSoftwareToken -> the secret, shown as text and as a QR code
                       -> VerifySoftwareToken (6 digits) -> SetUserMFAPreference
```

Turning MFA on needs the pool to allow authenticator apps (above). A pool that does not answers `SoftwareTokenMFANotFoundException`, and the dialog says that the owner of the deployment has to turn it on: until then no account admin can open the console.

- **The password goes from the dialog to Cognito over https and nowhere else.** The page keeps the tokens, never the password.
- **Where the session is kept** is the person's choice at sign-in: this browser (`localStorage`: still signed in after a restart) or this tab only (`sessionStorage`). An account admin is asked again in every new tab by default.
- **A token says the groups its user had when it was made.** A group given later is in the next token: the page asks Cognito for one (`REFRESH_TOKEN_AUTH`) when a service refused the account for want of a group, when the account console changed the account signed in, and when the person asks (**Read again**, **Refresh**), and sends the request again. Nobody signs in again for a group; a reload alone changes nothing, since the session is kept with its tokens.
- **A token is good until it expires** (one hour for an access token). Revoking an account therefore also turns it off in the user table, which every service of ours reads, so a revoked person is refused within a minute, not within the hour.
- **The authenticator app asked at every sign-in is of the account, not of the page.** An account that turned it on is asked for the code at every sign-in through every app client of the pool, also by programs that send a password themselves and know no such step. An account admin is therefore best an account of its own, not one that other programs sign in with. An app that asks a second factor of its own people does not need it: [what an app asks](#what-an-app-asks) is asked of a session when it reaches the app.
- **A code sent to the address signs a person in without a password**, where the deployment offers it. The account is the same one, with its user id and roles, whichever way it signs in.
- **An account admin may require MFA of an account** ([below](#an-account-that-must-use-mfa)): from then on our services serve it only with a session that passed MFA, and a session of before is refused at its next request.

## Registering, inside the page

Where the deployment lets people register by a password (`signUp.wayList` of the status of the account service has `password`), the sign-in form has one more step, **Create an account**; where it lets them register without one (`emailCode`), the step asks no password, and the person signs in by a code sent to the address once it is confirmed. The page calls the public api of Cognito itself, as for signing in:

<!--renderComp=DiagramText-->
```text
create an account (email, name?, password)        or no password: way emailCode
  -> SignUp   Username: the email, lower case   ClientMetadata: { returnUrl: this page, policy?, way? }
       the pool asks the account service (its trigger) BEFORE anything is made:
         the user name is not the email                 refused   signUpRefused:userNameNotEmail
         the sign-up policy does not let the address in refused   signUpRefused:notListed | notOffered
                                                                  | wayNotOffered | full
         the page names a policy the deployment has not refused   signUpRefused:policyUnknown
       the address has an account                       UsernameExistsException
  -> the account is made, not confirmed; Cognito sends the email of the confirmation link
  -> the form says: open the link of the email          [Send the email again]

the person opens the link (any browser, any device)
  -> this page, with ?auth=cognito.confirm&client=…&user=…&code=…
  -> ConfirmSignUp   the address is confirmed
       the account service is asked again: the account is given its rows of the user table, and
       the roles of the general policy (groups of the pool) when it registered under that one
  -> the form says so, the email filled in              sign in
```

### Named sign-up policies

A page of an application registers a person under a sign-up policy of its own, by its name ([named policies](../../../backend_remote/config/doc/README.md#named-policies)): `ClientMetadata.policy` of `SignUp`. The form is told the name by the place it stands at (`policy` of [the sign-in form](../../../main/doc_page_impl_auth.md#registering)).

<!--renderComp=DiagramText-->
```text
SignUp  ClientMetadata: { policy: "cv" }     decided by the policy cv; the account is made with no role
the account, signed in
  POST {accountApiUrl}/me/policy/take { policy: "cv" }     the roles of cv are given
  -> the page makes its credential anew: the next access token carries them
```

- **What is offered at such a place is what that policy offers**: `signUp.policyByName.{name}` of the status, in the place of the general `signUp`. A name the status has not: nobody registers there. Asking an account admin for an account is not offered there (a request is for an account of the deployment at large).
- **A registration is given what the policy it was made under gives.** Under a named one that is nothing at its confirmation: the roles are given when the account takes the policy. So an account that existed before takes them the same way, and the general roles (the management center) are never a side effect of registering for an application.
- **A place where nobody registers** says so to the form (`isSignUpOffered: false`): it only signs in.

- **A refusal has a word a page reads.** The pool answers `UserLambdaValidationException`, its message carrying `signUpRefused:{reason}` and a sentence; the page shows its own sentence for the reason.
- **An account that is not confirmed cannot be used.** Signing in to it is answered `UserNotConfirmedException`: the form goes to the step that says to open the link, and offers to send the email again (`ResendConfirmationCode`).
- **The first token of a new account says its roles**: they are given when the address is confirmed, before the first sign-in.
- **The password goes to Cognito and nowhere else**, as at signing in. The account service sees a registration (an address, a user name), never a password.

### The confirmation link

```text
{returnUrl}?auth=cognito.confirm&client={clientId}&user={user name}&code={code}
```

- **Written by the account service** where the pool asks for the text of the email. It leads to a page **the deployment lists** (`return_url_list` of its config): the page that registered asks to be that page (`ClientMetadata.returnUrl`), and is taken only when it is listed; the first listed one is used otherwise. So nobody has an email of the deployment point at a page of their own.
- **A deployment may also list pages by a pattern** (`return_url_pattern_list`: a `*` stands for one run of the path without `/`, never for a host), for pages of the backend that exist once per thing: the way in of every target of a deployment service (`https://{edge}/*/__gate/`). A pattern may say what the email calls the place. A pattern never covers a page an account made.
- **It carries everything**: the app client (which tells the page which auth provider it is for), the user name, the code. The page that opens it needs nothing kept from before, so the link works in another browser than the one that registered.
- **The client it names is the one a page signs in with** (`clientId`), whichever client registered: the account service writes it so. The page confirms the address through the sign-up client (`signUpClientId` of the status) all the same, and takes a link that names either.
- **Its parameters are taken off the address** once read ([coming back to the page](../../../main/doc_page_impl_auth.md#coming-back-to-the-page)), and the code is good once: a link opened a second time confirms nothing, and the form says to sign in.
- **A deployment that lists no page** sends the email of the pool as it is, with the code and no link.

## Signing in through another identity provider

Where the pool federates an identity provider (`federated` of the provider's config), the form has a button for it: **Continue with Google**. This is the one way in that leaves the page: Google signs people in on its own page.

<!--renderComp=DiagramText-->
```text
Continue with Google
  -> the page keeps, for this tab: a state, a proof key (PKCE), where the person is
  -> the page is left for
       https://{federated.domain}/oauth2/authorize
         ?identity_provider=Google&response_type=code&client_id={federated.clientId}
         &redirect_uri={this page, without its query}&scope=…&state=…
         &code_challenge=…&code_challenge_method=S256
  -> Google signs the person in; Cognito takes its answer
       the first time an identity comes in, the pool asks the account service (its trigger):
       the identity is bound to the account of its address, made now when there is none
       and the sign-up policy lets the address register (below)
  -> back at the page: ?code=…&state=…
  -> POST https://{federated.domain}/oauth2/token   grant_type=authorization_code, the code,
       the proof key                                  -> access, id and refresh tokens
  -> signed in; the person is taken back to where they left the page
```

- **No secret is in the page**: the code is changed for tokens with the proof key the tab made (authorization code with PKCE), which is what a client without a secret does.
- **`redirect_uri` is this page without its query**, and must be one of the addresses the deployment lists (the same list as for the confirmation link): Cognito refuses any other. So this way in works from the pages of a deployment, where the form with a password works from any origin.
- **The session is one of the pool**: its tokens are Cognito's, refreshed and revoked as those of any session, with the federated client (`REFRESH_TOKEN_AUTH`, `RevokeToken`). The page keeps the client with the tokens.
- **Why it did not work is said in the form**, after the return: the address may not register here (`signUpRefused:notListed` in what Cognito hands back), Google does not vouch for the address (`emailNotVerified`), the person turned back at Google.
- **An identity bound for the first time is signed in at the second try.** Cognito answers the very sign-in during which an identity was bound to an account with an error (*already found an entry for username*): the binding is made, and the same sign-in once more succeeds. The page starts it again by itself, once.
- **Signing out** ends the session of the pool on this browser (the refresh token revoked). The person stays signed in at Google, and at the hosted domain of the pool for a while, so the next **Continue with Google** asks nothing.

### One person, one account

<!--renderComp=DiagramText-->
```text
registered with a password, later "Continue with Google" of the same address
  -> the identity is bound to the account it finds: the person is signed in to the account
     they had, with its user id, its roles and everything kept under it. no second account

registered with Google, later "Create an account" with the same address
  -> the address has an account: the form says so, and offers to sign in
     (with Google, or with a password chosen through "Forgot the password")
```

- **The account of an address is found by its user name**, which is the email in lower case for every account a person registers, whichever way they came in. An account an admin issued under another user name is never bound to automatically: an email proves nothing about it.
- **An account made for a Google identity is a full account of the pool**, confirmed, with a password nobody knows. The person signs in through Google, and may choose a password later (**Forgot the password** sends the code to the address).
- **Google must vouch for the address** (`email_verified`), or nothing is bound and nothing is made.
- **A registration nobody confirmed proves nothing.** Whoever sent it chose its password and may not own the address. When Google vouches for that address, the unconfirmed registration is dropped and the account made anew, so no password a stranger chose opens it.
- **Signing in a second way is not registering**: the sign-up policy decides who may make an account, not which ways an account has. A first sign-in with Google of an address that has no account *is* a registration, and is the policy's to refuse.
- **The user table has both identities** under the one user id (`cognito#{sub}`, and `google#{id at Google}` with `via: cognito`): `identityList` of `GET /me` lists them, and the session view of the provider says them (**Signs in with**).
- **A session Google signed in never passed the MFA of the pool**: Cognito asks its second factor of no such sign-in. Its tokens are of the federated client, so every service knows it, and where MFA is asked the session is answered `-7 mfaSignInRequired`: the person signs in with the password and the code ([below](#an-account-that-must-use-mfa)).

## The level of a session

What a service may ask of a session besides its roles: **how it began** (its way) and **which second factor it passed**. The pool says both in the token (`amr`: `pwd`, `email_otp`, `otp`, `mfa`), and the account service keeps what a session passed with it.

| way | the session began |
| --- | --- |
| `password` | with the password (whatever was asked after it) |
| `emailCode` | with a code sent to the address, and no password |
| `google` | through an identity provider the pool federates (by its app client, or by what the provider said) |

| factor | the session passed it when |
| --- | --- |
| `authenticator` | the pool asked the code of the authenticator app at its sign-in (`amr` has `mfa` and `otp`), or the account service checked the code of the **authenticator for apps** for this session ([below](#the-authenticator-for-apps)) |
| `emailCode` | the pool asked a code sent to the address on top of the password (`amr` has `pwd`, `email_otp` and `mfa`): a session that began with the password and was stepped up |

- **A session is known by `origin_jti`**: every token refreshed from one sign-in carries it. A second factor the pool asks of a session that is signed in (a step-up) begins a session of its own, with new tokens; the page puts them in the place of the old ones and revokes the old refresh token.
- **A token without `amr`** (a pool before the claim) is read as before it: the way is `password`, and the session passed the authenticator when it signed in after the app was on.
- **A session of a federated identity provider passed no factor of the pool**, whatever the provider asked; it may pass the authenticator for apps.

## What an app asks

A service may ask more of a session than its role: the rules of the service ([access](../../../backend_remote/config/doc/README.md#access)), what an account admin requires of the account ([below](#an-account-that-must-use-mfa)), and what an **app** asks of the session that reaches its data ([apps](../../../backend_remote/config/doc/README.md#apps)): a way it began, a second factor of a list. A request that does not meet it is answered:

| code, `data.reason` | the page |
| --- | --- |
| `-7 wayNotAllowed` (`wayList`, `way`, `app`) | says which ways the app lets in, and signs the person in again one of them |
| `-7 mfaStepUpRequired` (`factorList`, `way`, `isAuthenticatorSet`, `app`) | asks a code the session can pass now, and sends the request again: the code of the authenticator for apps where it counts and is set (`POST /me/authenticator/check`), or a code sent to the address where `emailCode` counts and the session began with the password (the pool's step-up, below) |
| `-7 mfaSignInRequired` | signs the person in again: only the authenticator the pool asks at sign-in counts, and it can be asked only there |
| `-8 mfaSetupRequired` (`factorList`, `isAuthenticatorSet`, `isAuthenticatorAtSignIn`) | leads the person to set up the authenticator for apps (or, where only the account's own requirement asks, the authenticator at sign-in), then asks its code |

<!--renderComp=DiagramText-->
```text
a code sent to the address, asked of a session that is signed in (emailCode counts, the session began with the password)
  -> InitiateAuth USER_AUTH  { USERNAME, ACCESS_TOKEN: the session's, TARGET_ACR_VALUES: urn:cognito:loa:3 }
       -> challenge EMAIL_OTP                     the code of the email
       -> RespondToAuthChallenge EMAIL_OTP_CODE   -> new tokens, amr [pwd, email_otp, mfa]: a new session
  -> the page keeps the new session, revokes the old refresh token, and sends the request again

the code of the authenticator for apps, for this session
  -> POST {accountApiUrl}/me/authenticator/check { code }    the account service marks the session (origin_jti)
  -> the page sends the request again: every service reads the mark with the profile of the account
```

- **The page asks, the services decide.** A page that knows its app may ask the code before it reaches the data, to spare a refusal; it is never what lets a request in.
- **Nothing a session holds is ended**: a step-up adds to the session; a session that is asked to sign in again another way keeps working where it was let in.
- **The level asked is the one of the data**, so a session may reach the data of two apps that ask different things: the page asks the factor each one asks, when it reaches it.

## The account service

Requests are `{accountApiUrl}{route}`, json, answered `{ code, message, data }` and nothing else at the top level, as the [storage contract](storage-contract.md#requests) says it, with its codes (`0`, `-1`, `-3`, `-7` not signed in, `-8` not allowed with `data.reason`, `-10` over a limit with `data.limit`). CORS as there. Routes under `/me` and `/admin` need `Authorization: Bearer {access token}`: an id token is refused (`-7`).

- **A failure of the service itself** is `-1` with http 500, as at the storage service.
- **What AWS answers itself** comes in its own shape, and the client reads it by its http status: `401 { "message": "Unauthorized" }` is `-7`, `429` (the request rate passed) is `-10`, the `404 { "message": "Not Found" }` of a path outside `/me` and `/admin` is `-1`. An unknown path under `/me` or `/admin` is the service's own `-3`.
- **An account that is disabled or deleted** is answered `-8` with `data.reason: "accountDisabled"` on every route under `/me` and `/admin`, while its token is still good.

### For everyone

```text
GET  /status             { service: "react-doc-account", contractVersion: 1,
                           auth: { kind: "cognito", region, userPoolId, clientId,
                                   wayList: ["password", "emailCode", "google"],    the ways the pool signs people in
                                   signUpClientId?,                    the client a page registers with
                                   federated?: { domain, clientId, providerList: [{ id, way, label }] } },
                           signUp: { mode: "closed" | "allowList" | "open",
                                     wayList: ["password", "google"],    the ways offered NOW
                                     isRequestOffered,
                                     policyByName: { name: { mode, wayList } } },    the named policies
                           isRegisterRequestOffered }
POST /register/request   { email, name, note? }     { requestId }
```

`auth.wayList` is how the pool signs people in: `password` always, `emailCode` where it sends a code to the address (the form offers **Email me a code**), and the identity providers it federates. A named sign-up policy says which of them a person **registers** by there (`signUp.policyByName.{name}.wayList`, empty where nobody registers: it never keeps an account from signing in); an app says which of them a session may have begun by to reach its data ([apps](../../../backend_remote/config/doc/README.md#apps)). The page learns the second from a refusal `wayNotAllowed` (`data.wayList`) and offers those ways alone when it asks the person to sign in again.

`signUp` is what the page shows of registering: `wayList` has `password` where the form offers **Create an account**, and `google` where a first sign-in with Google may make an account; it is empty where nobody registers (`mode: "closed"`). It is read from the sign-up policy as it holds now, so a change of the policy shows without anything deployed. A policy that cannot be read is said as closed.

`register/request` is the one write without a token. It records a request for an account admin to look at and answers the same for any well-formed email, so it tells nobody which emails have accounts (the pool is never asked). It is throttled, keeps at most a few hundred open requests, one per email, and a request left unanswered is dropped after 30 days.

| case | answer |
| --- | --- |
| the same email again | the `requestId` it has already; nothing is written |
| the open requests are at their cap | `-10`, `data.limit: "requestOpenCount"`, for every email alike |
| the deployment does not offer requests (`isRegisterRequestOffered: false`) | `-8`, `data.reason: "registerRequestNotOffered"` |
| an email over 254 characters, a name over 100, a note over 1000 | `-1` |

### For a signed-in person

```text
GET  /me                 { user }
POST /me/name/set        { name }                   { user }
POST /me/policy/take     { policy }                 { policy, roleList, roleGivenList }

user = { userId, userName, name, email, status: "active" | "disabled", groupList, isAdmin, isMfaEnabled,
         isMfaRequired, timeMfaRequired, isAuthenticatorSet, timeAuthenticatorSet, cognitoStatus, timeCreated,
         allowanceList: [{ name, value }],
         identityList: [{ authSystemType, userIdFromAuth, via }] }
me   = user & { mfaAccess: "ok" | "setupRequired" | "stepUpRequired" | "signInRequired",   (GET /me only: what the services
                isSessionFederated,                                       make of the session that asked; whether another
                session: { way, factorList } }                            identity provider signed it in; its level)
```

`me/policy/take` gives the account what a [named sign-up policy](#named-sign-up-policies) gives: `roleList` is what the policy gives, `roleGivenList` what the account did not hold yet. The address of the account (one somebody confirmed), the mode and the cap of the policy decide: `-8` `signUpRefused` with `data.refusal` (`notOffered`, `notListed`, `full`, `emailNotVerified`) when it is not let in, `-3` for a policy the deployment has not. An account that holds every role of the policy is answered without being asked again.

`/me` is what the page shows as "signed in as", and how it learns the user id our services use. The first `/me` of a person the user table does not know yet (an account made in the AWS console) adds them to it. `me/name/set` writes the name into the user table and into the pool, so the next id token carries it.

| field of `user` | meaning |
| --- | --- |
| `status` | `disabled` when the user table says so, or the pool has the identity disabled |
| `isAdmin` | in the group `account-admin`: the admin routes take it when `isMfaEnabled` is true too |
| `isMfaRequired`, `timeMfaRequired` | an account admin requires MFA of the account, since that time (`""` when not required) |
| `isMfaEnabled` | the authenticator app the pool asks at every sign-in is on |
| `isAuthenticatorSet`, `timeAuthenticatorSet` | the account has an [authenticator for apps](#the-authenticator-for-apps), since that time |
| `session` | of `/me` only: the [level of the session](#the-level-of-a-session) that asked: `way`, and the factors it passed (`factorList`) |
| `mfaAccess` | of `/me` only: `ok`, or why the services refuse this session under the account's own requirement: the account has no second factor it could pass (`setupRequired`), the session can pass one now, the code of the authenticator for apps (`stepUpRequired`: `POST /me/authenticator/check`), or only signing in again passes it (`signInRequired`) |
| `allowanceList` | what an account admin gave this account beside its groups, by name ([An allowance of an account](#an-allowance-of-an-account)) |
| `identityList` | every identity bound to the user: `authSystemType` `cognito` (the account of the pool, `userIdFromAuth` its subject) and the identity providers bound to it (`google`, `userIdFromAuth` its id there, `via: "cognito"`: the auth system that holds the binding) |
| `cognitoStatus` | the state of the identity in the pool (`CONFIRMED`, `FORCE_CHANGE_PASSWORD` while the first sign-in is pending, `RESET_REQUIRED`, …); `""` for a user of the table without an identity in the pool |
| `timeCreated` | the time format of the project, in `+00`: `20261114_07443316+00` (a request has it too) |

### The authenticator for apps

An authenticator app the account service keeps for the account, asked **only where something asks a second factor**: an app ([what an app asks](#what-an-app-asks)), a rule of a service, the account's own requirement. It is the account's second factor for apps that ask one, without the code at every sign-in. (The authenticator app of the pool cannot be that: anyone with the password alone could register another one through the pool and pass it.)

```text
POST /me/authenticator/start     {}          { secret, uri }   a new secret, not yet the account's (shown as a QR code)
POST /me/authenticator/confirm   { code }    { user }          the secret becomes the authenticator for apps; this session passed it
POST /me/authenticator/check     { code }    { user, session } this session passed it (a step-up)
POST /me/authenticator/remove    {}          { user }          the account has none any more
```

- **Setting it up asks more than the password.** A session may set up the first one only when it passed something a password alone does not give: a code sent to the address (it began with one, or was stepped up to one), an identity provider the pool federates, the authenticator the pool asks at sign-in. Else `-8 authenticatorProofRequired` (`data.factorList`: what the page may ask first). So whoever has only the password cannot make the account's second factor theirs.
- **Replacing or removing it asks it**: a session that passed the authenticator (this one, or the one the pool asks at sign-in). A lost device is an account admin's `mfa/reset`, which removes it.
- **A code is good once**, and only within a minute of its time. Wrong codes are counted: past a few within some minutes, `-10` (`data.limit: "authenticatorAttempt"`) until the time passes. A wrong code is `-1` with `data.reason: "codeMismatch"`; a `check` of an account that has none, or a `confirm` without a `start`, is `-1` with `data.reason: "authenticatorNone"`.
- **The page passes the proof first, then asks again.** Refused with `authenticatorProofRequired`, it asks what `data.factorList` names (`emailCode`: the pool's step-up to a code sent to the address, [above](#what-an-app-asks); `authenticator`: the code of the one the account has, `check`), then sends the same request once more; an empty list leaves signing in again.
- **The secret never leaves the service again**: `start` answers it once, and it is kept where only the account service reads it.
- **The mark is of one session** (`origin_jti` of the token): another sign-in, another browser is asked again. The account service keeps the marks of the last sessions on the profile row, which every service reads anyway.

### Links of an account

An **account link** is a public link of an account: anyone holding it uses one app as that account, without signing in, to read only or to read and change. What a link is, what it may never do, and how every service limits a request that came by one is said in `@react-doc/backend_remote/account-link/doc/README.md`; the account service keeps the links and answers these routes:

```text
POST /me/link/list     { app? }                                    { linkList: [link], describe }
POST /me/link/create   { app, permissionList, expire, note? }      { link }
POST /me/link/set      { linkId, permissionList?, expire?, note? } { link }
POST /me/link/revoke   { linkId }                                  { link }
POST /me/link/remove   { linkId }                                  { linkId }

POST /link/open        { token }                                   { link, account, roleList }
```

- **The five under `/me` are the owner's**, asked with the access token of a person signed in like every route under `/me`, and never with the token of a link. They are the link api of the package public-link (`@react-doc/package/public-link/doc/README.md#the-contract`): the page makes it of them (`accountLinkApiCreate`, handed out by the auth layer as `linkApiGet`), with the target `{ app }`.
- **A link keeps the level of the session that issued it** ([the level of a session](#the-level-of-a-session)), and every service serves it where that session would have been served: data of an app that asks what the session did not meet is `-8 linkMfaRequired` to whoever holds the link. And the owner lists, issues and changes the links of such an app only with a session that meets what the app asks (a link is a way into the app as long as it lives): else the refusal of the app (`mfaStepUpRequired`, …), and the page steps up and asks again. Revoking and removing ask nothing more.
- **`/link/open` is answered to anybody**, without a token of an account: what a page asks first when it is opened by a link. `-7` with `data.reason` (`linkUnknown`, `linkRevoked`, `linkExpired`, `accountDisabled`) for a link that opens nothing.
- **The address of a link** is built by the page, from where it is itself opened (`accountLinkUrlBuild`): `{page}?auth=cognito.link&token={token}`, or the way in of a product, `{product}__gate/?key={target}&auth=cognito.link&token={token}`. The kind takes the two parameters off the address like those of the confirmation link.
- **The session it makes is of a link**, kept by the tab alone ([a session of a link](../../../main/doc_page_impl_auth.md#a-session-of-a-link)). Its data is what `/link/open` answered and the token; its credential is `{ token, tokenType: "Link", pathPrefix: "/l" }`, so a service is asked at its link door (`{url}/l{route}`, `Authorization: Link {token}`). Nothing refreshes it: it lasts until the link ends or is revoked.
- **Nothing of the account itself is asked through a link**: the page sends no route under `/me` or `/admin` and no call of the user pool with the token of a link (each is refused in the page, `-8`), and the provider shows who the link acts as and what it gives, without the password, the authenticator app and the roles read again.

### For an account admin

Every route below is refused with `-8` unless the caller is in the group `account-admin` **and has MFA turned on** (`data.reason`: `adminRequired`, `mfaRequired`). The group claim of the token is not enough: the pool must still have the caller enabled and in the group, so an admin who was removed is refused before its token expires.

```text
GET  /admin/user/list                                        { userList: [user] }
POST /admin/user/create     { userName?, email, name?, groupList? }   { user }     an invitation with a temporary password
                                                                                   goes to the email; userName defaults to it
POST /admin/user/update     { userId, name?, groupList? }    { user }
POST /admin/user/disable    { userId }                       { user }     cannot sign in, every session ended, refused by our services
POST /admin/user/enable     { userId }                       { user }
POST /admin/user/delete     { userId }                       {}           the identities and the rows of the user table removed;
                                                                          the data other services hold under the user id stays
POST /admin/user/password/reset   { userId }                 { user }     a new invitation while the first sign-in is pending;
                                                                          else a reset code by email
POST /admin/user/session/revoke   { userId }                 { user }     every refresh token of the user ended
POST /admin/user/mfa/reset  { userId }                       { user }     MFA turned off, for a lost device: the app asked
                                                                          at sign-in and the authenticator for apps
POST /admin/user/mfa/require { userId, isRequired }          { user }     MFA required of the account (or not): every
                                                                          session it holds is ended when required
POST /admin/user/allowance/set { userId, name, value }       { user }     one allowance of the account written; value
                                                                          null: taken away
GET  /admin/group/list                                       { groupList: [{ name, description, isAdminGroup, isDefault }] }
GET  /admin/request/list                                     { requestList: [request] }
POST /admin/request/approve { requestId, userName?, groupList? }   { user }     creates the account (as user/create)
POST /admin/request/reject  { requestId }                    {}

request = { requestId, email, name, note, timeCreated }
```

- **An admin cannot lock itself out**: it cannot disable or delete itself, nor take the group `account-admin` from itself (`-8`, `data.reason: "selfLockout"`). Turning off its own MFA is allowed: the console then closes until it is on again.
- **`user/list` is the pool joined with the user table.** A user of the pool the table does not know yet is added by it; a user of the table without an identity in the pool is listed with `cognitoStatus: ""`.
- **`user/create` and `request/approve`:** `groupList` absent gives the default groups, `[]` none; a group the pool does not have is `-1`. A user name that is taken is `-1`; the same email under another user name is allowed.
- **`user/password/reset`** of an account that signed in before ends its password at once: the next sign-in is told so and asks for the code of the email ([Signing in](#signing-in-inside-the-page)).
- **`user/delete` and a token still good.** The access token of a deleted account lives up to an hour. The account service refuses it; a service that resolves a token to a user by itself would make a new, empty user for it. Disabling an account first and deleting it an hour later closes the gap ([what is left](README.md#what-is-left-for-later)).
- **A deployment may be set not to send email** (config of the service, for tests): accounts are then made without an invitation, and `user/password/reset` is refused (`-1`).
- **`groupList` of an update replaces** the groups of the user. The groups a new account gets when none are named are config of the service (`group_default_list`); `group/list` marks them `isDefault`, so the console checks them first.
- **Why MFA is checked by the service.** A user pool cannot ask MFA of one group only. With MFA `OPTIONAL`, a user who turned it on is asked for the code at every sign-in, so "has MFA on" means "every session of this user passed MFA". The service reads it from the pool for the caller, per request (cached for a minute).

### An allowance of an account

A group says what kind of account an account is, for every service alike. An **allowance** is something one account was given by itself: a name and a small mapping, written by an account admin and read by the service the name belongs to.

```text
POST /admin/user/allowance/set { userId, name: "template/*", value: { instanceCountMax: 3 } }
user.allowanceList = [{ name: "template/*", value: { instanceCountMax: 3 } }]
```

- **A name** is lower case letters, digits and `. _ / * -`, at most 128; **a value** is a mapping of at most 20 keys (words of letters and digits) whose values are `true`, `false`, a whole number or a text of at most 200 characters. Anything else is `-1`, and nothing is written. An account holds at most 50.
- **What a name means is its reader's**, and this service keeps it without reading it. The names there are now: `template/{templateId}` and `template/*`, read by the vault service of the remote backend (`@react-doc/backend_remote/template/doc/README.md#who-may-and-how-many`): `isAllowed` (whether this account may make instances of the template: `false` takes it away, `true` opens one that is offered to listed accounts), `instanceCountMax` (how many it may hold).
- **It holds at the next request of the account.** A service reads it with the profile of the account, which it reads for every request anyway: no session ends, and nobody signs in again.
- **An allowance says what an account may, never what it holds.** How much of something an account has now is counted by the service that keeps the things, and said by that service (`GET /account` of it): a copy kept here would only drift.

### An account that must use MFA

The pool asks MFA of nobody (`OPTIONAL`), and asks the code at every sign-in of an account that turned an authenticator app on. An account admin may **require** MFA of an account, for one that reaches what matters (the account admin's own, an account publishing pages). The requirement is ours, kept in the profile row of the user table, and every service of ours enforces it as it enforces a disabled account, through the same shared reading of the user table:

```text
an admin requires MFA of an account     POST /admin/user/mfa/require { userId, isRequired: true }
  -> the profile row: mfaRequired, the time it was required
  -> every refresh token of the account ended (as session/revoke)

a request of that account, at any service of ours
  -> the account has no authenticator app on (as the account service last read the pool)     -8  mfaSetupRequired
  -> the session signed in (auth_time of the token) before it was required, or before its
     app was turned on                                                                        -7  mfaSignInRequired
  -> else                                                                                      served
```

- **So a session that did not pass MFA is never served.** With the app on, Cognito asks the code at every sign-in; a token signed in after both times passed it. A session of before, still within its hour, is refused at its very next request: the services read the profile row for every request, not from a cache.
- **Turning the app on is the one thing left to an account without it.** `/me` answers it, with `mfaAccess`, and the page turns the app on through Cognito as for any account; `/me` then reads the pool again and records the time the app was turned on (`mfaEnabledTime` of the profile row). The session that did it began before, so the next step is to sign in again, with the code.
- **The services know the app from the profile row**, which the account service keeps in step with the pool whenever it reads the account (`/me`, the console's list, every admin route about it). An account turning its app off through Cognito's own api, past the page, is caught at its next such read; it needs a session that passed MFA to do so, so it opens nothing to someone holding the password alone.
- **The authenticator for apps passes it too**: an account that has one is answered `-7 mfaStepUpRequired` (`factorList: [authenticator]`) by a session that did not give its code, and the page asks the code (`POST /me/authenticator/check`) without a sign-in; `/me` says it `mfaAccess: "stepUpRequired"`. `-8 mfaSetupRequired` is then for an account with neither app.
- **`isRequired: false`** lifts the requirement and ends nothing. `mfa/reset` of a required account (a lost device) leaves it required: it must turn an app on again before it is served.
- **An admin may require MFA of itself**; its own sessions end too, and it signs in again with its code. Every admin route asks MFA of its caller anyway.
- Codes: `-7` with `data.reason: "mfaSignInRequired"` (sign in again; the page offers it), `-8` with `data.reason: "mfaSetupRequired"` (turn the app on). The storage service, the share service of the asset service and the account service answer them alike.
- **A service may ask MFA of the accounts it serves by a rule**, whoever requires what of the account: the services of the remote backend do, where the access rule an account satisfies asks it (`@react-doc/backend_remote/code/doc/remote-code-contract.md#who-is-served`). They apply the same rule with the requirement always on: an account without an authenticator app is `-8 mfaSetupRequired`, a session that began before the app was on `-7 mfaSignInRequired`. The requirement then has no time of its own, so a session only has to be younger than the app.
- **A session another identity provider signed in is never one that passed MFA**, whatever its time: where MFA is asked (of the account, or by a rule of a service) it is `-7 mfaSignInRequired`, and an account admin signed in that way is refused the admin routes the same way. A service knows such a session by the app client of its token.

## First use

```text
the owner of the deployment, once
  -> ensure_architect.py of _0_auth_cognito: the pool, the app client, the groups, the tables, the account service;
     the first account admin is a user named in its config, put into account-admin
  -> an auth provider object in a doc page, with the four values the script prints
  -> signs in (the temporary password is replaced), opens the mode "admin" of the object
       -> "turn on MFA to manage accounts": the QR code, the 6 digits -> the console opens

a new person, where the deployment lets people register
  -> the sign-in form, "Create an account": email, a password      (or "Continue with Google")
  -> an email with a link; the link opens the page, the address is confirmed
  -> the person signs in, with the roles the deployment gives a new account

a new person, where it does not
  -> the sign-in form, "Ask for an account": email, name, a note
  -> the account admin sees the request in the console, approves it with the groups it should have
  -> an email with a user name and a temporary password
  -> the person signs in, chooses a password, and the storage point works
```

## Another identity provider

Two different things:

- **An identity provider the pool federates** (Google today): a way in *through* Cognito, bound to the account of its address ([above](#signing-in-through-another-identity-provider)). A second one (an OIDC or SAML provider) is one more entry of the pool's config and of `providerList`; the page and the services change nothing.
- **Another identity provider in the place of Cognito** (Clerk, a server of one's own): another auth kind on the page, and another issuer of tokens for the backends. The page's side of that seam is [the auth layer](../../../main/doc_page_impl_auth.md#another-identity-provider); the backends' side, with what of this contract a replacement keeps and what it replaces, is `@aws_oa/_0_auth_cognito/auth_cognito_impl.md#another-identity-provider`. The user id, and everything a service keeps under it, does not change with it: an identity of the new provider is bound to the user it belongs to.

What is not built: a person binding or unbinding an identity themselves ([what is left](README.md#what-is-left-for-later)).
