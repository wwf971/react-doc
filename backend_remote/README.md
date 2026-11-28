<!-- The remote backend of react-doc: what keeps a doc page's code (and, with the subsystems to come, its documents and deployments) in a cloud instead of on a desk. This document is the root: its subsystems, where a contract and a backend live, the rules they share. The code subsystem: code/doc/README.md. Its design on AWS: aws/remote-code-aws.md. -->

# The Remote Backend

A doc page of react-doc lives on a desk: its documents and its code are folders, and a development server reads and writes them. The **remote backend** is what stands in the place of those folders and that server when a doc page lives in a cloud. It is made of **subsystems**, each keeping one sort of thing and answering requests about it.

<!--renderComp=DiagramText-->
```text
on a desk                              in a cloud: the remote backend
┌───────────────────────────────┐      ┌────────────────────────────────────┐
│ a checkout of react-doc and   │      │ the code service                   │
│ of the packages (folders)     │ ───► │   git repositories, commits,       │
│                               │      │   parses, libraries                │
└───────────────────────────────┘      └────────────────────────────────────┘
```

## A contract here, a backend elsewhere

Every subsystem is two things, kept apart:

- **A contract**, in this folder: what a backend answers (its routes, shapes and codes) and what its resources mean. It names no platform. The page's side (a client, a portal) is written against it alone, as a react-doc package beside it.
- **A backend**, outside this repository: code that answers the contract on one platform. The design of a backend on a platform is written here, in a folder of that platform (`aws/`), because it is read together with the contract; its code and scripts live with the platform's other services (`@aws_oa`).

So react-doc knows of no platform, and a second backend (another cloud, a server of one's own, a process on a desk) is a second folder elsewhere, with the same page.

| subsystem | keeps | its contract and portal | its backend on AWS |
| --- | --- | --- | --- |
| **code** | the code a doc page is built from: git repositories, commits, what they declare, libraries | [`code/`](code/doc/README.md), the package `remote-code` | [`aws/remote-code-aws.md`](aws/remote-code-aws.md), `@aws_oa/_6_remote_code` |

The subsystems that follow (the documents and workspaces of a vault, deployments) are in [TODO](../main/doc_page_impl_TODO.md#remote).

## What the subsystems share

- **One shape for every answer**: `{ code, message, data }`, as everywhere in react-doc ([one shape for every answer](../AGENTS.md#one-shape-for-every-answer)).
- **A backend is asked by the page itself**, over https, as the person signed in: a credential of the [auth layer](../main/doc_page_impl_auth.md), handed out by an auth provider of the page. So it works from a built page as from a development server.
- **Who is served is decided by the backend, at every request**: a role the account holds, and, where a subsystem asks for it, a session that passed a second factor (MFA). A page only shows what the session says.
- **Everything is kept per account**, under the user id of the backend's own user table, never under a name.
- **Ids are made by the backend** (`0-9a-z`, no meaning in them); **a time is a text with its zone** (`20261129_04044312+09`).
- **A resource of one kind has a place of its own** in what a backend stores (on AWS: a prefix of a bucket per kind, below the user id).
- **Long work is an action**: a request starts it and answers at once, and the action says how it goes. No request waits for a repository to be fetched.
- **The logic of a backend knows no platform**: what answers a route is written against a table and a store of objects it is handed, so the same code runs in a function of a cloud, in a container and on a desk. The platform is at its edges only (the door a request comes through, the adapters of the table and the store, how an action is started).

## Folders

```text
backend_remote/
  README.md               this document
  code/                   the code subsystem: the package remote-code
    doc/                    what it is, its contract, what a parse reads
    comp-mdx/               its console and its portal
  aws/                    the design of the backends on AWS
    remote-code-aws.md
```
