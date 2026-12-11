<!-- The components of the package public-link, demonstrated: the panel of the links of a made-up document and the Share button, over the link api kept in memory (comp-mdx/demo/). Nothing is sent anywhere. Parent document: README.md -->

# Public links, demonstrated

The block below is the [panel](./README.md#the-panel) of the public links of a made-up document. Its links are kept by the [link api in memory](./README.md#the-link-api-in-memory): nothing leaves the browser, and what is issued here is gone when the page is left. Four links are there already, one in each state a link can be seen in.

<!--renderComp=PublicLinkDemo-->
```text
(the public links of a made-up document: drawn by the page)
```

## What to try

| do | what happens |
| --- | --- |
| click a row | the address of its link is copied, and the row says so for a moment. A revoked link opens nothing, so its address is not copied, and the line over the table says why |
| **Issue a link** | the [dialog](./README.md#the-dialog): what the link gives (Read is given by every link here, and says why), how long it is valid, a note. Nothing is made before **Issue the link**; then the dialog shows the address, with the button copying it |
| issue a link valid for **1 minute**, and wait | its state turns to Expired the moment its time passes, without a request: a state is a fact of time |
| the ⋯ of a row, or a right click on it → **Details** | its address and its token, what it gives, its times, and the history of its states as a table |
| ⋯ → **Change…** | the same dialog, filled with what the link has. Save is greyed out until something differs, and says so |
| ⋯ → **Change…** on the expired link, and a validity | the link is active again; its history says *made valid again* |
| ⋯ → **Revoke** | asked in the row itself: **Revoke** or **Cancel** (a click elsewhere, or Escape, withdraws the question). A revoked link is final |
| ⋯ → **Forget** | a revoked link is forgotten at once, an expired one after a question; for a link that still works it is greyed out, and says why |
| issue links until five are not revoked | **Issue a link** is greyed out, and the line over the table says why: the service of the demonstration keeps five at most |

## In the bar of an app

An app that has no room for the panel puts the [Share button](./README.md#the-button) in its bar: the number on it is how many links work now, and the panel opens in a dialog. This document has no link yet.

<!--renderComp=PublicLinkDemo,view=button-->
```text
(the bar of a made-up app with its Share button: drawn by the page)
```
