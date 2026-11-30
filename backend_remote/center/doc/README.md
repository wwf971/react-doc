<!-- The package remote-center: the management center of the remote backend of react-doc, the page an account comes in by and sees what it keeps at each service from. It answers no contract of its own. Parent document: @react-doc/backend_remote/README.md. What it asks of a service: the status and the account every contract has (../../code/doc/remote-code-contract.md#the-service). How a person signs in and registers: @react-doc/main/doc_page_impl_auth.md. -->

# remote-center: the Management Center

Each subsystem of the [remote backend](../../README.md) has a portal that works one service. The **management center** is the page that stands in front of them: where a person comes in, and where the account signed in sees, at a glance, what it keeps at each service. It is one frontend object with one component, shown as the **landing portal** of a doc page.

<!--renderComp=DiagramText-->
```text
 nobody signed in                         signed in
┌─────────────────────────────────────┐  ┌─────────────────────────────────────┐
│ Management center                   │  │ Management center      [Account] ⟳  │
│ what the place keeps    ┌─────────┐ │  │ Signed in as ada@…      [Sign out]  │
│  ▣ Vaults               │ Sign in │ │  │ ┌─────────────────────────────────┐ │
│  │ a deployment names…  │ email   │ │  │ │ ▣ Vaults                 [Open] │ │
│  ▣ Deployments          │ password│ │  │ │ Vaults 1  Doc pages 3  Size 2 MB│ │
│  │ an environment…      │ ─ or ─  │ │  │ └─────────────────────────────────┘ │
│  ▣ Code                 │ Google  │ │  │  │ a deployment names a workspace   │
│                         │ Create… │ │  │ ┌─────────────────────────────────┐ │
│                         └─────────┘ │  │ │ ▣ Deployments            [Open] │ │
└─────────────────────────────────────┘  └─────────────────────────────────────┘
```

## What it is, and what it is not

- **A way in.** While nobody is signed in, the home shows the sign-in form of its auth provider standing in the page (`AuthSignInPanel` of the [auth layer](../../../main/doc_page_impl_auth.md#signing-in)), not a button that opens a dialog. Registering, a forgotten password, a second factor and another identity provider are steps of that form, drawn by the auth kind of the provider: the center draws none of them and knows no identity provider. A person who comes back to the page (from the link of a confirmation email, from Google) lands here, and the form says what came back.
- **A summary, not a console.** Signed in, each service is a block: its name, a few numbers of what the account holds there, and **Open**, which opens the portal of that service. Everything a person does with a vault or a deployment happens in that portal.
- **Structure first.** The blocks stand one below the other with one line between two of them saying what relates them (*a deployment names a workspace of a vault*), so the top level says how the things of an account hang together before it says how many there are.
- **It answers no contract.** The center asks a service only the two things every service of the backend answers the same way: `GET /status` (what it is, [who it serves](../../config/doc/README.md#access)) and `GET /account` (what the account holds). So it works with any service that keeps to the shared rules, and a new service is one more entry of a list.
- **It decides nothing.** A service that does not serve the account says so in its block, with why and the one thing to do: the account holds no role the service serves (an account admin gives one), the role it holds is served with MFA only and it has no authenticator app (open the account), its session did not pass MFA (sign in again). The words are worked out of what the service answered ([center-format.js](../comp-mdx/home/center-format.js)).

## A center in a doc page

A center is a frontend object of the type `remote-center.center`. It keeps nothing of the services: which auth provider signs people in, and which service objects of the page it shows, in the metadata of its entry.

```yaml
# the entry asset of the object
name: Home
type: remote-center.center
metadata:
  remoteCenter:
    authProvider: frontend:w6wt3un5mhu      # the auth provider people sign in to
    title: Management center
    says: Your doc pages, workspaces and vaults in the cloud, and where they are placed.
    accountDoc: ~center/account.md          # the document where an account is managed
    serviceList:                            # in the order they are shown
      - key: vault
        object: frontend:w6wt3ur183q        # a service object of the page
        metadataKey: remoteVault            # where that object names its service: metadata.remoteVault.url
        portal: manage                      # the portal of that object a block opens
        label: Vaults
        says: "What a page shows: doc pages and workspaces as folders of files, with snapshots."
        relation: a deployment names a workspace of a vault     # how it relates to the next one
        factList:                           # what of GET /account of the service a block says
          - { key: vaultCount, label: Vaults }
          - { key: docPageCount, label: Doc pages }
          - { key: size, label: Size, format: size }
```

- **A service is named, not copied.** Where a service is reached is said once, in the entry of its own object (`metadata.{metadataKey}.url`); the center reads it from there.
- **A fact is a key of the account.** `factList` names keys of `account` as the contract of that service answers them; `format: size` says a number of bytes. A key the account has not is shown as a dash, so a list written for a later version of a service breaks nothing.
- **The page opens with it** when its config says so: `PortalDefault: frontend:{id}/home` ([Portals](../../../main/doc_page_impl_portal.md#config)). A link to a document, or to the portal of a service, still opens that.

| what the type brings | |
| --- | --- |
| mode `home` | the home as a block of a document |
| portal `home` (label **Home**) | the same in the whole window, with the switcher of portals at the left of its bar and the documents at the right |

## From a new person to a doc page

What the home is for, start to end, on a backend that offers registering ([the sign-up policy](../../config/doc/README.md#signup)):

<!--renderComp=DiagramText-->
```text
a person opens the page
  -> Home, nobody signed in: the sign-in form
  -> "Create an account": an email, a password        (or "Continue with Google")
       -> the identity provider sends an email with a link
  -> the link opens the page again: the address is confirmed,
     the form says so and has the email filled in
  -> signs in
  -> Home, signed in: the blocks of the services
       Vaults        1 vault (the default vault of the account)   [Open]
  -> Open: the portal Vault. a doc page, a workspace, made there
```

- **The account has a vault from the start.** The vault service makes the [default vault](../../vault/doc/README.md#the-default-vault) of an account the first time it serves it, so the block says one vault before the person made anything.
- **Which blocks open** is what the deployment decided: the roles an account that registered is given, and the roles each service serves, are two sections of [its shared config](../../config/doc/README.md).

## Files

```text
doc-package.yaml            the package (it needs remote-console)
type.yaml                   remote-center.center: mode home, portal home
doc/README.md               this document
comp-mdx/home/
  CenterHome.jsx            the home: the way in, or the blocks of the services
  CenterPortal.jsx          the portal (the home in the whole window), and the mode
  CenterStore.js            what was read of each service: its status, the account there
  center-format.js          a service said by what it answered; pure (center-format.test.js)
  RemoteCenter.css          the two layouts and the line between two blocks
  remote-center-comp.js     the two components registered
```

## What is left for later

- **What changed since the last visit.** A block says counts. The latest actions of a service (a build that ended, a snapshot taken) would say more, and each service already answers them in its overview.
- **A block of the account itself** (its identities, its second factor) beside the services, instead of a button to the document where they are managed.
