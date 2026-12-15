<!-- Products of the remote backend of react-doc: workspaces of one account placed as an application for other people, who register and sign in at its own pages and land in its entry portal, never in the consoles. One concept kept by the parts that own its pieces: the deployment service the product (its parts, its entry, its ways in, the target type that shows it), the accounts and the shared config its permission (a role) and who may take it (a sign-up policy). This document says what a product is, what is whose, where what a person writes is kept, and walks through one product (a CV application). It answers no contract of its own: the routes are in the contracts it names. Parent document: @react-doc/backend_remote/README.md. -->

# Products

The [management center](../../center/doc/README.md) is for people who make things: an account that registers there keeps vaults, workspaces and deployments, and works in the consoles. Most people a thing is made for want none of that. They want the application: an address, a page to register or sign in at, and then the app. A **product** is how workspaces of one account are placed that way.

<!--renderComp=DiagramText-->
```text
 the operator (an account that runs the backend)        a person
┌────────────────────────────────────────────┐
│ product CV                                 │         opens the address of the product
│   permission   the role product-cv         │           │ no cookie: sent to its way in
│   parts        /        deployment CV      │           ▼
│                /guide/  deployment Guide   │         ┌──────────────────────────────┐
│   entry        the part at /, its portal   │         │ way in "join"                │
│                Desk                        │         │   Create an account          │
│   ways in      join     registers under    │         │   (the sign-up policy cv     │
│                         the policy cv      │         │    gives the role product-cv)│
│                signin   signs in           │         │ way in "signin": Sign in     │
│        │ placed at                         │         └──────────────┬───────────────┘
│        ▼                                   │                        │ holds the role: let in
│ target (type product)   an address         │ ◄──────────────────────┘
│   every part at its path, one release      │         lands in the entry portal (the Desk),
└────────────────────────────────────────────┘         signed in, with data of their own
```

## The concepts

- **A product** is workspaces of one account placed as one application for other people. It has a name and a line that says what it is.
- **Its permission** is what a person must hold to use it: **a role** of the [auth layer](../../../main/doc_page_impl_auth.md#accounts-and-roles) (`product-cv`). Only an account that holds it is let in. A product names one role, and nothing else decides who may.
- **Its app** is the [app of the shared config](../../config/doc/README.md#apps) whose pages it shows (`cv`): what that app asks of a session (a way it began, a second factor) its way in asks too, before it gives the cookie. A product names one app, or none.
- **Its parts** are what it shows: each a [deployment](../../deploy/doc/README.md#the-concepts) (one workspace with its doc pages, under an environment) at a path of the product's address. The part at the path `/` is **the entry part**.
- **Its entry** is what the address opens once a person is in: the entry part, at one of its [portals](../../../main/doc_page_impl_portal.md) (the documents of one of its doc pages, or an app of one of their objects).
- **A way in** is a page a person signs in or registers at. A product has one or more, each with a word in the address (`join`), a title, what the form opens with (signing in, or registering), and the **sign-up policy** a person registers under there. One of them is the default: where a visitor without a cookie is sent.
- **A sign-up policy** says who may register and what the account is given ([the shared config](../../config/doc/README.md#signup)). A backend has a general one (the management center) and **named ones**. A way in names a policy, and the policy gives the role of the product: that is how registering at a way in opens the product.
- **A product target** is a [target](../../deploy/doc/README.md#the-concepts) of the type `product`: an address that shows one product, every part at its path, as one release.

## One concept, kept where its pieces are

A product is no subsystem. Each piece lies with whoever keeps that sort of thing:

| who | what of a product it keeps | why there |
| --- | --- | --- |
| **the deployment service** | the product: its parts, its entry, its ways in, the role it names; the target type that shows it; the way in asking whether an account holds the role | a product is deployments placed at an address with a say on who sees them: all of it is what this service keeps ([contract](../../deploy/doc/remote-deploy-contract.md#products)) |
| **accounts** (the auth layer and its identity provider) | who holds the role | a role is what an account holds; no service keeps a list of members beside it |
| **the shared config** | the named sign-up policies: who may register under one, and the roles it gives; the app the product names: what it asks of a session, and which data is its | who may make an account and what it is given, and what a session must pass to reach the data of an app, are the deployment's to say, in one place ([SignUp](../../config/doc/README.md#named-policies), [apps](../../config/doc/README.md#apps)) |
| **the vault service** | nothing new: the workspaces of a product are roots of its owner like any other | a product changes nothing of what a root is |
| **the code service** | nothing new: the environment of a part is its owner's | a product is built by its owner |

<!--renderComp=DiagramText-->
```text
the shared config        signUp.policyByName.cv      who registers; gives: product-cv, doc-storage
                                 ▲ named by a way in            │ given to the account
the deployment service   product CV ── permission: the role product-cv ◄── held by: an account
                                 │ parts: deployments
the vault service        workspace CV workspace (the owner's)
```

- **Named, never held.** A product names a role and a policy by their names, as a deployment names a workspace. That the role exists where accounts are kept, and that the policy gives it, is the deployment's to see to; the [check](../../deploy/doc/remote-deploy-contract.md#the-check-of-a-product) of a product says when they do not agree.
- **The direction of knowing is the one there was.** The deployment service reads the shared config, as every service does, and asks the accounts nothing: an account says its roles with every request. The account service knows no product: it knows policies and roles.
- **No list of members.** Who may use a product is who holds its role. An account admin gives and takes the role where every role is given; a person takes it by a sign-up policy.

## One build for everybody

A product is **the owner's deployments, shown to everybody who is let in**. Nobody gets a copy: there is one build, and a new build is placed for all at once.

So what a person writes is not kept in the files of the workspace, which are the owner's. It is kept where the page keeps data per account: at a [storage point](../../../main/doc_page_impl_asset_storage.md) of a remote type, whose backend gives every account a space of its own.

<!--renderComp=DiagramText-->
```text
what every person sees alike     a partition of files      in the build: forms, examples
what each person writes          a remote partition        at the storage service, in a space of
                                                           the account signed in
```

This is the layout a [template](../../template/doc/README.md#where-the-items-of-an-instance-are-kept) is designed with, and for the same reason. The two differ in who holds the workspace:

| | an instance of a template | a product |
| --- | --- | --- |
| the workspace | a copy, in a vault of the person | the owner's, one for all |
| the person works in | the consoles, then their own deployment | the application only |
| a change by the owner reaches them | never (an instance stands alone) | with the next release |
| the person needs | the roles of the consoles | the role of the product |

A role the page itself needs (the one the storage service asks for) is given by the same sign-up policy: a policy lists every role its accounts start with.

## Ways in

A [target](../../deploy/doc/README.md#who-sees-it-who-edits-it) that not everybody sees sends a visitor to its way in: one page, built by the backend, the same for every target. A product gives that page its own words, and more than one face:

<!--renderComp=DiagramText-->
```text
{product address}                no cookie -> the default way in
{product address}join            a way in by its word -> {product address}__gate/?gate=join
{product address}__gate/         the page: says the product, and stands the sign-in form in the page
     the form opens with what the way in says (signing in | registering),
     and registers under the policy the way in names
```

- **A way in is words and a policy, not a page of its own.** The page is the one of the backend; a way in says its title, its line, what the form opens with, and under which policy a person registers there. So a product has a page to register at and a page to sign in at, or one page per campaign, without building anything.
- **Registering there makes an account, and signing in there takes the policy.** A person who registers at a way in is decided by its policy, before an account is made. Signed in, an account that does not hold the role yet is given what the policy gives, when the policy lets its address in: the way in asks the account service, once, and enters. The same holds for a person who had an account before (one of the management center, one of another product): they sign in, and are given the role the same way. Nobody registers twice.
- **A way in that names no policy only signs in.** An account that does not hold the role is told so there.
- **A way in asks what the app of the product asks.** The pages of a product reach the data of its app (the storage partitions of its types, the conversations of its doc page), and every service asks the session there what the app asks. The way in asks the same before it gives the cookie, of every account the role lets in, its owner too: a session that did not pass the factor the app asks is told how to pass it (`-7 mfaStepUpRequired`: the page asks the code and enters again; `-7 mfaSignInRequired`, `-7 wayNotAllowed`, `-8 mfaSetupRequired`), and is given nothing meanwhile. A link enters where the session that issued it would have (`-8 linkMfaRequired` otherwise). A cookie given before the app asked more lasts until its own end; the services refuse the data all the same.
- **The session is one.** The way in and the pages of the product are opened at one address, so the session a person began at the way in is the one the application reads its data with ([one session of an identity provider](../../../main/doc_page_impl_auth.md#sessions)).
- **A link of an account is another way in.** A person of the product may share what they have in it by an [account link](../../account-link/doc/README.md): an address of the way in that carries the link, `{product address}__gate/?key={target}&auth=cognito.link&token=…`. Whoever opens it signs in nowhere: the way in enters by the link (`POST /gate/link/enter`), takes no policy, and opens the application as the account that issued the link, to read only or to read and change, as its owner said. The tab keeps that for itself, so a person signed in in the same browser stays who they are ([a session of a link](../../../main/doc_page_impl_auth.md#a-session-of-a-link)). A link that works no more is said there, with the sign-in of the way in below it; a link of an account the product does not let in is told so.

## Its version, and an upgrade

The parts of a product are deployments, and a deployment may name **versions** of its doc pages instead of building what they hold now ([versions](../../version/doc/README.md)). A product built of such parts is **at a version**: what its targets show, each part as the versions its build read. Nothing its owner pushes or edits reaches the people of the product until it is **upgraded**: every part named at the latest versions, built, and placed once every build is built; a build that fails leaves the product as it was.

## What it takes to make one

<!--renderComp=DiagramText-->
```text
the deployment (files, scripts)
  a role for the product                  product-cv            where accounts are kept
  a sign-up policy that gives it          signUp.policyByName.cv: mode, allowList, roleList
the operator, in the console Deploy
  a deployment of the workspace           built; its portals as the product wants them
  New product                             made at once
    Permission: the role                  picked among those the policies give
                and the app               whose requirement its way in asks (the spec's app, else its policy)
    Parts: the deployment, at /           more workspaces at paths of their own
    Entry: a portal of the entry part     picked among those its check lists
    Ways in: join (registers, policy cv), signin
  New target of the product               an address
  Place                                   every part at its latest build, as one release
```

**Making a product asks for the level `system`** of the [access rules](../../config/doc/README.md#access) of the deployment service: it lets other accounts in and has people register, which is a matter of the backend.

## A walk through: a CV application

The package `cv` (`@cv-dev/cv/doc/README.md`) keeps a person's profile and their application documents and draws them; its portal **Desk** is an app over them. The workspace a [CV template](../../template/doc/README.md#a-walk-through-a-cv-workspace) is made of is also what a product is made of, as it is:

1. **The deployment** has a role `product-cv` and a sign-up policy `cv` that gives it together with the role of the storage service.
2. **The operator** deploys the workspace (the forms and the example person are files of it; the partition `real` of both objects is bound to the storage point), makes the product **CV** with that deployment at `/`, the Desk as its entry, a way in `join` that registers under `cv` and a way in `signin`, and places it at a product target.
3. **A person** opens `{address}join`, registers with an email and a password, and opens the link of the email: it leads to the way in of the product, which says the address is confirmed.
4. **They sign in.** The way in asks the account service for what the policy `cv` gives, is let in, and the address opens the Desk: the example cabinet as everybody sees it, and **My data** empty, at a space of their own account.
5. **They ask the assistant of the Desk.** The page declares the backend service subsystem of the deployment and that it relies on the service template `conversation` (its `service.yaml`): the assistant asks a language model through it, with a key group of the llm service opened to the role `product-cv` and to the app `cv`, so nobody pastes a key; its conversations are kept there for the account (`@cv-dev/cv/doc/cv-assistant.md#where-the-model-is-asked`).

What is whose, at the end:

| | kept by | whose |
| --- | --- | --- |
| the Desk, the forms, the example person | the deployment service: one release of the product | the operator's, seen by everybody let in |
| the profile and the documents a person wrote | the storage service: a space of their account | the person's alone |
| their conversations with the assistant | the conversation service: under the app `cv` of their account | the person's alone |
| who may use it | the accounts: the role `product-cv` | given by the policy, or by an account admin |

## What is left for later

- **An instance per person.** A product whose people each get a workspace of their own (a product over a [template](../../template/doc/README.md)): made unseen when a person first enters, built and shown at the product's address. It would let a product keep per-person data in files.
- **Leaving.** A person signing out inside the application keeps the cookie of the target until it ends; a way out that drops both.
- **More than one permission.** A product names one role. Roles per plan would be more keys of `permission`. Somebody who only reads what one account has there is let in by a link of that account today ([account links](../../account-link/doc/README.md)); a role that only reads, for every account of a product, is not here.
- **A way in at a name of a domain with another identity provider.** Google sends a person back to listed addresses only; a way in at a generated address or a domain name is listed by whoever runs the backend.
- **A way in with a look of its own** (a logo, colours) beyond its words.
