<!-- The chat components of the package ai-utils, demonstrated: a chat panel on a session whose model answers by a script of the page, and the assistant panel on a scripted service (comp-mdx/demo/). Nothing is sent anywhere. Parent document: README.md -->

# Chat panel, demonstrated

The panel below is the [chat panel](./README.md#the-panel) on a session of its own. Its model is a script of this page: it writes its answers a word at a time, as an endpoint streams them, and nothing leaves the browser. The conversation is kept in memory, and is gone when the page is left.

<!--renderComp=ChatPanelDemo,height=34rem-->
```text
(a chat panel whose model answers by a script: drawn by the page)
```

## What to try

| do | what happens |
| --- | --- |
| type a message, Enter | it is sent; the answer is written a word at a time. Shift + Enter breaks the line |
| type `{{` and a few letters | the documents and the people of the demonstration that match are listed (the people a moment later); Enter puts the chosen one into the text as one token |
| type `/` | the slash of the box: `/ref` (the same completion), `/clear` (the conversation emptied), and `/link`, the link kind of the page, which refers to one of its documents |
| paste a picture | it stands in the line as a token, where the caret is; the line keeps its height. A click on it shows the picture; Backspace after it takes it out whole |
| drop a file on the box, or use its button | it stands over the text, in a row of its own, with its own Remove |
| write the word **time** | the script calls its tool; under the answer, a row with the state of the tool. A click on the row shows what it was asked with and what it answered |
| write **broken** | the tool fails, the row says why, and the turn goes on |
| write **think** | what the script reasons is shown while it reasons, and goes when the answer is whole |
| write **long**, then scroll up | the list stops following the answer, and offers to go back to the latest |
| write **long**, then Stop | the turn stops; what was written is kept, marked as stopped |
| write **fail** | the turn fails: its message stands at the end, and what was said before stays |

## A box that is not in use

A box that cannot be typed in says why, in the box itself:

<!--renderComp=ChatPanelDemo,height=16rem,isDisabled=true-->
```text
(a chat panel whose box is switched off: drawn by the page)
```

## Assistant panel, on a scripted service

The [assistant panel](./README.md#the-assistant-panel) is the chat panel with the [bar of a service](./README.md#the-bar-of-a-service) as its head: which model is asked, and a key of one's own where the model needs one. Here the service is a script too: a service layer made in this page, with nothing behind it. The switch over the panel chooses the state that service is in.

<!--renderComp=AssistantPanelDemo,height=36rem-->
```text
(the assistant panel on a scripted service: drawn by the page)
```

| do | what happens |
| --- | --- |
| look at the bar as the page opens | the service is being reached; then the model it gives by default stands in the bar, and a message can be sent |
| open the model | the models of the service, by provider, each with its note; the field at the top finds one by a word of its name, its note or its provider |
| choose a model of **Own key** | the bar asks for a key, and the box says why nothing can be sent |
| paste anything into the field of the key, then Save (or Enter) | the key is held: the bar shows its two ends, never the whole. Escape or Cancel drops what was typed instead |
| switch **This tab** to **This browser** | the key is moved to where the browser keeps it until it is forgotten; a page opened later finds it |
| Forget | the key is taken out of where it was kept, and the bar asks for one again |
| choose a model of **House** while a key is held | a quiet mark says a key is kept; the model is not asked with it |
| set the service to **Down at first** | the bar says why it is not reached, with Try again, which reaches it |
| set the service to **No module** | the bar offers to read the page anew: a browser never asks again for a module that failed to load |
