<!-- The package ai-utils of react-doc: what a page talks to a language model with. The agent loop (tools run in the page), the session a component draws, and the chat box, the message list and the panel that draw it. It names no backend and no model: where the model is asked is handed in as one function. The service that hands it on a cloud, with its harness: @aws_oa/_doc_page_conversation. -->

# ai-utils

A page that talks to a language model needs three things, and this package is the three, with nothing of any backend in them. Beside them it has what an assistant working in an app needs: tools that answer pictures, a picture of what the page draws (taken by a tool, or dragged out by the person), tools the person is asked about first, a place for its panel, conversations that are kept and taken up again, its words in two languages, for a page without a backend a model asked from the page itself, and tools any conversation may have (the model drawing by writing a component, which runs in a sandboxed frame):

<!--renderComp=DiagramText-->
```text
 the person                     this package                                   handed in by whoever uses it
┌────────────────────┐   ┌──────────────────────────────────────────┐   ┌─────────────────────────────────┐
│ types, refers to   │   │ the chat box        what was typed, what │   │ complete(request)               │
│ things, puts a     │──►│ comp-mdx/chat/      was referred to, what│   │   one chat completion of an     │
│ picture in         │   │                     was put in           │   │   OpenAI-compatible endpoint:   │
│                    │   │ the session         the log, and what is │──►│   a service of the page, a key  │
│ reads the answer   │◄──│ comp-mdx/agent/     happening now        │   │   of the person's own           │
│ as it is written   │   │ the loop            the model asked, its │   │ tools                           │
└────────────────────┘   │                     tools run HERE, in   │◄──│   what the model may look at    │
                         │                     the page             │   │   and do in this page           │
                         └──────────────────────────────────────────┘   │ a store of the log              │
                                                                        └─────────────────────────────────┘
```

- **The model is one function.** `complete(request, { onChunk, signal })` asks one chat completion and answers `{ code, message, data }`. The package never learns where the model is: a harness of a backend service gives the function, or a test gives one that answers by a script.
- **The shapes are those of an OpenAI-compatible chat completion**, kept as they are on the wire (`messages`, `tools`, `tool_calls`, `finish_reason`): what most endpoints speak, so a key of the person's own is one more endpoint and no second shape.
- **The tools run in the page.** A tool is a function of the page (`run(args)`): what the person looks at, what a document holds. The model asks for it, the loop runs it here and sends its answer back. Nothing of the page is sent that a tool did not answer.

## The agent

`comp-mdx/agent/`: no React, and the first two files no MobX.

| file | what it is |
| --- | --- |
| `agent-message.js` | the shapes, pure: the chunks of an answer added up (`chunkAccumulatorCreate`, `chunkApply`, `accumulatorMessageGet`, `completionBuild`), the tools as a request names them (`toolListRequestBuild`), the arguments of a call (`toolArgumentsRead`), the words of a content (`contentTextGet`), token counts (`usageAdd`) |
| `agent-loop.js` | `agentTurnRun`: one turn. The model is asked, the tools it calls are run, their answers sent back, until it answers without a call (or `stepMax` times) |
| `AgentSession.js` | `AgentSession`: a conversation as a page keeps and draws it (MobX): the log, what is happening now, `send`, `stop`, `load`, `clear` |

### A tool

```js
{
  name: 'focusGet',                                   // letters, digits, _ : what the model calls it
  description: 'What the person has open now.',       // read by the model: when to call it, what it answers
  parameters: { type: 'object', properties: { path: { type: 'string', description: '…' } }, required: [] },   // a JSON schema
  run: async (args, { signal }) => ({ path: '/example/cv/general' }),   // any json value; a text is sent as it is
}
```

- **What a tool answers** is words: a text, or any json value. A tool that shows the model something answers **pictures** beside them, `toolAnswerBuild(value, [{ url, name? }])` (a screenshot of what the person works on, as a data address): its tool message then carries parts, its words first and each picture after, as a message of the person does, and the model looks at them. An endpoint that reads no picture in the answer of a tool reads the words alone.
- **An answer with pictures is told by its mark, never by its class** (`toolAnswerIs`: a symbol of the registry of the runtime). The loop that reads an answer may be another copy of this package than the one a tool was written against: a harness a service brings as a module of its own carries its copy, and an instance of the class of one copy is none of the other's. For the same reason what the page says once for the package (the language shown) is kept once for the runtime, not per copy.
- **A tool the person is asked about first** says so for a call: `confirmGet(args)` answers what the person is asked (`{ title, text, kind?, isDanger?, allowLabel?, declineLabel? }`), or nothing when this call needs no asking ([Asking first](#asking-first)).

A tool that throws, a tool the model names that is none, arguments that do not read or do not fit the schema: each is answered **to the model** as a tool message that says what went wrong, and the turn goes on. An answer that was cut at its length limit, or that the endpoint declined, runs no tool (a call in it may be half written): the turn ends there and says why (`-10` with `data.reason: length`, `-8` with `refusal`).

### A turn

```js
const result = await agentTurnRun({ complete, messageList, toolList, request: { model }, stepMax: 8, signal, onEvent });
// -> { code, message, data: { messageList, usage, stepCount, finishReason } }
//    messageList: the messages the turn made (assistant, tool), also when it failed or was stopped
```

`onEvent` is told what happens as it happens: `step`, `delta` (the answer so far: `text`, `toolCallList`, and `reasoningText`, what the model says of its reasoning meanwhile), `message`, `toolConfirm` (the person is asked whether a tool may run), `toolStart`, `toolEnd` (`isError`; `isDeclined` when the person said no).

### Asking first

Some things a tool does should not happen without the person's yes: something is deleted, something new is made. Such a tool says so for a call (`confirmGet(args)`), and **the loop asks before the tool runs and waits for the answer** (`confirmAsk({ call, confirm, signal })`, given to `agentTurnRun`; a session gives its own). Allowed, the tool runs. Declined, it does not, and the model is answered that the person declined (a tool message, so the turn goes on and the model says what it does instead). Stopping the turn declines. **Where nobody can be asked, such a call is not run**: the loop never runs past it.

- **A session asks through its state**: `session.confirmPending` (`{ id, call: { id, name, args }, confirm }`) while a tool waits, `session.confirmAnswer(isAllowed)` answers it. The message list draws it ([below](#the-message-list)): what is about to happen, in the words the tool gave, and two buttons.
- **Whether a call is asked about is a policy, never written into a tool.** A host sorts what its tools do into kinds and keeps the policy in an `AgentConfirmStore` (`comp-mdx/confirm/`): each kind asked about by default or not, the person switching it, and a kind the host **enforces** asked about always. A tool's `confirmGet` asks the store (`isAsked(kind)`) and answers what the person is asked, or nothing.

  ```js
  const confirm = new AgentConfirmStore({ storageKey: 'my-app.assistant.confirm', kindList: [
    { id: 'delete', label: 'Deleting a document', isEnforced: true },   // always: cannot be switched off
    { id: 'create', label: 'Making a document', isAsked: true },        // by default, the person may switch it off
    { id: 'edit', label: 'Changing a document' },                       // not, unless the person switches it on
  ] });
  const tool = { name: 'docDelete', …, confirmGet: (args) => (confirm.isAsked('delete') ? { kind: 'delete', isDanger: true, title: `Delete ${args.name}?`, allowLabel: 'Delete it', declineLabel: 'Keep it' } : null) };
  ```

- `AgentConfirmControl` is the policy as one control of the head of a panel: a button saying how many kinds are asked about, under it the kinds, each switched by a press; an enforced one is marked, greyed, and says why (`config.labelGet(kind)` names a kind in the language of the host).

### A conversation is only added to

Every request carries the whole conversation as it was sent and answered. **Nothing sent is changed afterwards**: no message is edited, reordered or dropped, each answer of the model is sent back as it came (with what it carries beyond its words: an endpoint may put there what it needs to go on from where it was), the system text stays what it was at the first turn, and the tools stay the same.

- **Why.** An endpoint keeps what it read of a conversation, and what its model reasoned, only for a conversation that stayed as it was. One that was edited is read again from its start (slower, dearer), and what the model had reasoned is lost or refused.
- **What changes from turn to turn has two places**: the message of the person (`contextTextGet`: what is true now, in front of what they typed), and the tools (the model asks when it wants to know). Never the system text.

### A session

```js
const session = new AgentSession({
  complete,                       // where the model is asked
  logStore,                       // where the log is kept; in memory when absent
  toolListGet: () => [...],       // read when a turn starts; the same tools through a conversation
  systemTextGet: () => '…',       // read once, at the first turn; sent first with every request, no entry of the log
  contextTextGet: () => '…',      // what is true now (what the person looks at): sent with their message, in front of it
  requestGet: () => ({ model }),  // what every request carries beside its messages and tools
  referenceResolve,               // (reference) -> { code, data: { text } }: a thing referred to, as words
  resumeHintGet: () => '…',       // what the host adds when the conversation is taken up again (below)
  answerFileListGet,              // ({ message, completion, fileKeep, signal }) -> { attachList, failList }: the files
                                  // an answer brought, kept before it is told whole (#what-one-provider-does-of-its-own)
  isReadOnly,                     // a conversation that is only read here: load() reads it, send() is refused
});
await session.load();
await session.send({ text, partList, attachList, refList });   // or a text
session.stop();
```

| what a component reads (observable) | |
| --- | --- |
| `entryList` | the log: `[{ id, time, message, meta }]`. `message` is an OpenAI message. `meta` is what the page knows beside it: `{ text, attachList, refList, author? }` of what a person sent, `{ usage, model, keySource?, keyLabel?, x_provider?, attachList? }` of an answer (the model asked; where its key came from, when the service says: `x_key` of the completion; what its provider said beside it in its own words, as the completion said it: `x_provider`; the files it brought, kept as files: `attachList`), `{ isPartial }` of an answer that was stopped, `{ isError }` of a tool that failed |
| `status`, `statusMessage` | `idle`, `loading`, `running`, `error` |
| `streaming` | while a turn runs: `{ step, text, reasoningText, toolCallList, toolRunList: [{ id, name, args, state: confirming \| running \| done \| error \| declined }] }` |
| `confirmPending` | a tool waits for the person to say whether it may run: `{ id, call, confirm }`, `null` otherwise; `confirmAnswer(isAllowed)` answers it ([Asking first](#asking-first)) |
| `usage` | the token counts of the conversation, added up |
| `logMessage` | what the store of the log last refused, `''` when it took everything |
| `fileMessage` | what of the pictures and files of the last message was not kept as a file, and why (`''` when all was) |
| `fileUrl(url)` | where a picture or a file a message names is shown from ([files of a log](#files-of-a-log)): the url itself where a page shows it as it is (a data address), `''` while it is asked for, `null` when it is kept no more |

`entryShownListBuild(entryList)` gives what a list draws: the messages of the person and of the model, each answer with the tools it called and what each answered.

### A conversation taken up again

A model reads a conversation as one stretch of time. One that was kept and is opened again a day later reads the same to it as one that never paused: it would go on from what it saw then (the state a tool answered, a picture it took), and that may no longer hold. So **the first message after a pause says, in front of what the person typed, that the conversation paused, for how long, and that what was seen before is to be looked at again** (`agent/agent-resume.js`).

| when | what the note says |
| --- | --- |
| the log was **read back from its store** (`load()`: the page was opened anew, the conversation chosen from a list), whatever the time between | *the conversation is taken up again*, how long after its last message (with both times, each with its zone), that the page was opened anew and nothing seen before is certain to hold, that a tool running then did not finish |
| the same page, and nothing said for `resumeGapMs` or longer (30 minutes; `0`: never) | *time has passed*, how long, and that the person may have changed things meanwhile |

Both end the same way: look again with the tools that read before relying on anything from earlier, or changing anything, and say what changed. **The host adds what that means in its app** (`resumeHintGet`, or `resumeHint`: which tools to call first, what may be gone); `resumeTextGet(state)` gives the whole note instead.

- **It is part of the message of the person**, as what is true now is (`contextTextGet`): a conversation is only added to, and its system text stays what it was.
- **The entry keeps what it was told** (`meta.resume: { kind: reloaded | paused, gapMs }`), and the message list draws the pause as a line across the list where it was (*Taken up again · 2 days later*).
- **A call of a tool the log ends with and nothing answered** (the page went while it ran) **is answered before the next turn**, as not run (`logCallOpenListGet`): a log is only sent whole when every call of it has its answer, and it is only added to, so the answer is an entry like any other (`meta.isLost`).

**A branch** is how a conversation goes on differently from an earlier place, since it is only added to: a new conversation whose log is the first's up to there. `entryListBranchGet(entryList, entryId, { isEntryKept })` (`agent/agent-message.js`) gives that log: up to and including the entry, with the answers of the tools it called, or (`isEntryKept: false`) what was before it. Whoever keeps the log makes the conversation (an app its own item; a service its `conversationFork`).

**The store of the log** is three functions, so a log is kept wherever its page keeps things: `{ load() -> { code, message, data: { entryList } }, append(entryList) -> { code, message }, clear?() }`, and, where it keeps the files of its messages too, `fileKeep`, `fileUrlGet` ([below](#files-of-a-log)). A harness of a conversation service keeps it at the service; an app keeps it in an item of its own frontend object.

### Files of a log

**A picture or a file a person puts into a message is kept as a file, and the message names it.** Every request carries the whole conversation again, so a picture carried as its bytes (a data address) makes every later turn larger, until an endpoint or a service refuses it; and a log that holds the bytes of its pictures is rewritten whole with every message. Whoever keeps the log keeps its files, where it keeps things:

```text
logStore.fileKeep(file) -> { code, message, data: { url } }
  file   { name, mime, size, url? (a data address: a picture as the box read it), blob? (the file itself), bytes? }
  url    what the message names it by from then on: a url only its keeper reads (attachment:{sha256} of a
         conversation service), never its bytes
logStore.fileUrlGet(urlList) -> { code, message, data: { byUrl: { [url]: { url, validMs? } } } }
  where a page shows (or saves) each from: an address of the page, or one valid validMs (0: always); one
  the keeper holds no more is left out
logStore.fileSourceGet?(url) -> { code, message, data: { bytes | blob, mime, name } }
  its bytes: for a service a model is asked through that holds a copy of the file and lost it
```

- **What is kept** (`messageFileKeep` of `agent/agent-file.js`, when a session sends): every asset of the message, a picture of the text (its `image_url` part), a picture put with the message, and a file put with it (a text too: its words still go to the model, and the file is kept to be read again). **One asset is kept once**, by its id, whichever lists name it (a picture of the text is named by its part and by `assetList`). The message names each by the url `fileKeep` answered: in its part, and in `meta.attachList` (`url`).
- **A picture a tool answered is kept the same way** (`contentFileKeep`, by the loop's `toolContentMap`): a screenshot the model took stands in its tool message by the url `fileKeep` answered, so a conversation with many of them is as small to send as one with none.
- **What the keeper did not take stays as it came**: a picture as its data address, a file as its name, and `session.fileMessage` says which and why. A store without `fileKeep` (the log in memory) keeps every picture in its message as before.
- **What the model reads** is the message as it is kept: a picture named by its url. The function that asks the model knows what the name stands for (a conversation service resolves `attachment:{sha256}` to an address the provider reads).
- **Where a list shows it from**: `session.fileUrl(url)` (`FileUrlStore`): asked of `fileUrlGet` once, every url read in one drawing asked together, kept while it is valid and asked again before it ends. It is read **while a list is drawn**, and what draws it is drawn again when the address arrives: neither `fileUrl` nor the store's `get` is an action (what an action reads is followed by nobody), and the rows that read it are observers. Anything else that draws as a session (a room of a link) gives its own `fileUrl`.
- **A file the box read** keeps the file itself (`blob` of an asset, `assetRead`), and the id and name of a picture of the text beside its part (`id`, `name`): neither is sent to a model.
- **The page shows what it has.** A picture sent from this page is the very picture its keeper keeps: until the page is opened again, a message shows it from the page (the box keeps what it handed, `assetLocalKeep` of `chat/chat-asset-local.js`, by the id of the asset), never waiting for an address from the keeper.

### What the person sends

`send` takes a text, or what the chat box hands (below):

```text
{ text,          what was typed, as words
  partList,      the same in the order it was typed, with what stands in the text (a picture):
                 OpenAI content parts { type: 'text', text } | { type: 'image_url', image_url: { url } }
  attachList,    what was put WITH the message: [{ id, kind: image | text | file, name, mime, size, url?, text?, blob?, note? }]
                 (blob: the file itself, kept as a file where the log keeps files; note: what the host
                 says of a picture it made, read by the model in front of the picture)
  assetList,     optional: EVERY asset of the message, with it or in its text, in the order put in:
                 [{ id, kind, name, mime, size, url?, blob?, note?, width?, height?, place: line | over }].
                 kept beside the message as meta.attachList and drawn from it; never read by the model
                 (what it reads of them stands in partList and attachList)
  textPartList,  optional: what was typed as it is drawn again, a label where a token stood:
                 [{ type: 'text', text } | { type: 'asset', id, name } | { type: 'ref', kind, id, label }]
  refList,       the things referred to: [{ kind, id, label }]
  author,        optional, { kind, name }: who wrote it, when it was not the person at the page (somebody
                 who joined the conversation from elsewhere). kept as meta.author, and said to the
                 model in front of what they wrote
  meta }         optional: what the host keeps beside the message (where it came from), merged into
                 the meta of its entry and read by nothing here
```

The message the model reads is built in this order: what is true now (`contextTextGet`), the things referred to (each resolved to words by `referenceResolve`, under its label), what was put with the message, who wrote it when somebody else did, then what was typed. A picture is an `image_url` part: named by its file where the store of the log keeps files ([files of a log](#files-of-a-log)), else its data address; a picture the host made itself has what it shows said in front of it (`note`: [A picture of the page](#a-picture-of-the-page)); a file that is neither a picture nor words is named with its type and size, so the model knows it is there and cannot be read (and kept as a file, where the log keeps files).

## A model asked from the page

`comp-mdx/direct/`: for a page **without a backend** (a static site), which has no service to ask a model through and none to hold a key. The page asks the model itself: the person pastes a key of their own, the browser keeps it, and each request goes from the browser straight to the API of the model.

- `claude-direct.js`: `claudeCompleteBuild({ keyGet, modelGet, optionGet })` is the one function a loop asks with, asking Claude through the Messages API with the Anthropic SDK (loaded when a model is first asked, so a page that never asks does not carry it). A request in the shapes of this package becomes a Messages request, the events of its stream become chunks, its final message the completion; **what Claude answered goes back as it came** (`x_replay`: its own blocks, its reasoning among them), as the conversation has to stay what it was. Its mapping is the one the Claude provider of a backend's llm service does on a server, so a conversation reads the same wherever it was held. A failure is answered by its kind (the key refused, asked too often, the request refused, not reached), in the codes and reasons of a service.
- `claude-direct-harness.js`: `claudeDirectHarness`, a harness made in the page, of no service. **The store of a service takes it in place of a service** (`harnessCreate`), so the bar, the dialog of the keys and the assistant panel are what they are for a service, with the key of the browser as the only key there is:

  ```js
  const store = new AgentServiceStore({ harnessCreate: claudeDirectHarness.create, storageKey: 'my-app.assistant' });
  const session = store.sessionCreate({ systemText, toolList, contextTextGet, stepMax });   // once store.status is ready
  ```

- **What it costs to do so**: the key is in the browser of the person (for the tab, or until forgotten), and what is asked is billed to its account. A page that has a backend asks through a service instead, where a key can be kept, shared and limited.
- This harness keeps no conversations itself: a page without a backend keeps them in the browser ([Conversations kept](#conversations-kept): `conversationKeeperBrowserCreate`). A session made without a store for its log keeps it in memory, gone with the page.

## A service that asks the model

`comp-mdx/service/`: a page's connection to a service that asks a model for it, and what draws it. The agent above is handed one function, `complete`; where a page has a service for that (a service of its backend, which asks a model with the key of whoever runs it, or with a key of the person's own), something has to hold the instance of the service, bring its `complete`, list its models and keep that key. That is the store of the service, `AgentServiceStore`; its bar and the assistant panel draw it.

<!--renderComp=DiagramText-->
```text
 the page                                            the service
┌────────────────────────────────────────────┐   ┌───────────────────────────────┐
│ AssistantPanel                             │   │ an instance the account holds │
│   AgentServiceBar   the model, the key,    │   │ (made when it holds none)     │
│                     the state              │   │                               │
│   ChatPanel         on a session of the    │   │ its module brings a library:  │
│                     harness                │   │ the harness                   │
│          ▲                                 │   │   create({ service, docPage,  │
│ AgentServiceStore   status, modelList,     │──►│            secretGet })       │
│                     model, apiKey, keyKeep │   │   -> modelList()              │
│          ▲                                 │   │      sessionCreate(option)    │
│ the service layer of the page              │   └───────────────────────────────┘
│   instanceOfTemplateEnsure, handleGet      │
└────────────────────────────────────────────┘
```

### The harness

The store knows no service by name: the host says which template, and which library of its module is the harness (`libraryId`, `harness` when absent). A harness, whoever brings it, is made and used the same way:

```text
library.create({ service, docPage, secretGet }) -> harness
  service     { call(api, params, option), stream(api, params, option), libraryLoad(id) }: the
              instance, as the service layer of the page hands it
  docPage     what the page names itself with at the service ('' for none)
  secretGet   () -> { apiKey } | undefined: read whenever a model is asked
harness.modelList()            -> { code, message, data: { data: [{ id, label, note, provider, keyMode, isDefault, contextWindow? }],
                                  providerList?: [{ name, label, type, keyMode, apiList }] } }
harness.sessionCreate(option)  -> an AgentSession; option.keyChoiceGet: () -> where the key comes from
harness.providerApiCall(provider, api, params, { keyChoice })
                               optional: an api a provider declares of its own (#what-one-provider-does-of-its-own)
harness.keys                   optional: { list(), add({ label, provider, apiKey, isDefault }),
                               update(keyId, patch), remove(keyId) }: the keys the account keeps at
                               the service, and the key groups opened to it
harness.conversations          optional: the keeper of the conversations the service keeps for the
                               account (#conversations-kept); store.conversationKeeper hands it on
```

A harness that needs no service ([A model asked from the page](#a-model-asked-from-the-page)) is handed to the store as the function that makes it (`harnessCreate`): nothing is reached and no instance is held, the rest is the same.

```js
const store = new AgentServiceStore({ serviceStore, templateName, libraryId, docPage, storageKey });
await store.connect();                       // the instance held, the harness loaded, the models listed
const session = store.sessionCreate(option); // a session of the harness, asked of the model chosen; null until ready
```

| what a component reads (observable) | |
| --- | --- |
| `status`, `message` | `idle`, `connecting`, `ready`, `unavailable` (the page reaches no such service), `error` |
| `modelList`, `model`, `modelSelected` | the models the service lists, the id of the one chosen, the one chosen |
| `providerList`, `providerSelected` | the providers of the models, each with the apis it declares of its own (`apiList`), where the harness lists them; the provider of the model chosen |
| `isKeyNeeded`, `apiKey`, `keyHint`, `keyKeep` | whether the model chosen is asked with a key (`keyMode: caller`); the key of this browser, its two ends, where it is kept (`tab`, `browser`) |
| `keyChoice`, `keyResolved` | where the key of a call comes from, for this tab (below), and what that gives for the provider of the model chosen |
| `isKeyListOffered`, `keyList`, `keyGroupList`, `keyProviderList`, `keyListStatus` | whether the harness brings keys; the account's keys at the service, the key groups opened to it, the providers a key may be for |
| `unreadyReason` | why no message can be sent now, in words; `''` when one can |

`modelSet(id)`, `keySet(text)`, `keyKeepSet(keep)`, `keyForget()`, `keyChoiceSet(choice)`, `keyAdd({ label, provider, apiKey, isDefault })`, `keyDefaultSet(keyId)`, `keyRemove(keyId)` change them; `connect()` asked again after it failed asks the service again. `providerApiCall(provider, api, params)` asks an api a provider declares of its own with the key chosen in this tab, as a chat of that provider would be asked.

### Where the key lives

A model whose `keyMode` is `caller` is asked with a key, and **where the key comes from is the key choice of the tab** (`keyChoice`, kept in the session storage of the browser):

| choice | the key | the call carries |
| --- | --- | --- |
| `default` | the account's default key at the service for the provider of the model, else the first key group opened to it that gives that provider | `keyChoice: { source: "default" }` |
| `browser` | a key of the person's own held by this browser | the key as its secret, `keyChoice: { source: "call" }` |
| `own:{keyId}` | a key the account keeps at the service | `keyChoice: { source: "own", keyId }` |
| `group:{groupId}` | a key of a key group opened to the account | `keyChoice: { source: "group", groupId }` |

- **A key of this browser** is pasted in the dialog of the keys, handed to the harness when a model is asked (`secretGet`, only while it is the one chosen), and sent with that request alone: **no server keeps it**. It is kept where the person says: for as long as the tab is open (the session storage of the browser), or in the browser until it is forgotten (its local storage). A key pasted is chosen. A page that held one before keys were kept at the service asks with it as before.
- **A key kept at the service** is sent once, as the secret of the call that adds it, and kept by the service for the account alone: the page never reads it again, and shows its name, its provider and its two ends. One per provider is the default.
- **A key group** is whoever runs the backend's, opened to the account: the page lists it and the models it gives, never a key of it.
- A harness that brings no keys knows the key of this browser alone. No store of the page, no document and no log holds a key, and nothing draws one whole.

### The bar of a service

`AgentServiceBar`: one row saying how the page stands to the service, and holding what the person decides of it. It fits the head of a chat panel, wraps into more rows where the panel is narrow, and is as high whatever state it shows.

- **While the service is reached**: a quiet line saying so. **Not reached**: why, in words, and **Try again**; where the module of the service did not load, **Reload the page** instead, since a browser never asks again for a module that failed while the page is open.
- **The model**: a button naming the one chosen; under it the models of the service, each with its note, by provider where there are several, with a field to find one in from 8 models on (a word of its name, its note or its provider). ↑ ↓ and Enter choose, Escape closes.
- **The key**, one button for a model that needs one, saying where its key comes from (`Key: default · work · sk-ant-…a1b2`, `Key: Team (shared)`, `Key: this browser · sk-ant-…9f3c`; in the color of what is wrong where the choice gives none). Its menu: **Default** (what it gives now), the key of this browser (or **Paste a key…**), the keys kept at the service for the provider of the model (or **Add a key…**), the key groups that give it, and **Manage keys…**. A model that needs none shows the button of the dialog alone.
- **Manage keys…** is a dialog of one size with three sections: **This browser** (paste, a draft saved once by **Save** or Enter and dropped by **Cancel** or Escape; where it is kept as a state to switch, **This tab** | **This browser**; **Forget**), **Kept at the service** (the account's keys as a table: name, provider, two ends, the default marked; **Add a key** opens a form saved once; the ⋯ of a row asks with it in this tab, makes it the default, removes it after asking), **Shared key groups** (the groups opened to the account and the models they give, read only).

```text
data.store      the store of the service (AgentServiceStore)
config.title    what stands at the left of the row
onEvent('modelChange', { model })          a model was chosen
onEvent('keyChange', { isHeld, keep, choice })   a key was chosen, saved, moved or forgotten (never the key)
```

### The assistant panel

`AssistantPanel`: the [chat panel](#the-panel) on a session of the harness, with the bar as its head. It reaches the service as it is drawn (`store.connect()`), and while no message can be sent its box is not in use and says why (`store.unreadyReason`). The host makes the session once the store is ready; without one the panel is the bar alone.

```jsx
const session = useMemo(() => store.sessionCreate({ systemText, contextTextGet, toolListGet, referenceResolve }), [store, store.harness]);
<AssistantPanel
  data={{ store, session }}
  config={{ title, emptyText, placeholder, referenceSourceList, commandList, tokenIdList, attachAccept }}
  onEvent={onEvent}
/>
```

`data.conversations` (a `ConversationListStore`, [below](#conversations-kept)) puts the control of the conversations into the head, on a row of its own, and the panel draws the session of the conversation that is open: `data.session` need not be given then. A session that is only read (`isReadOnly`) has its box out of use, saying why.

`config.title` stands at the left of the bar, `config.headTrailing` at the right end of its first row (where the panel stands and the way out of it: what a dock gives), `config.headExtra` after the key (what is asked about first: `AgentConfirmControl`); the rest of `config` is the chat panel's. `data.boxStore` is handed on to it. [Chat panel, demonstrated](./demo.md#assistant-panel-on-a-scripted-service) runs it on a service made in the page.

## What one provider does of its own

**The shapes of this package are those of the OpenAI-compatible chat completion, and stay a thin wrapper over it.** What a single provider rolls out (Claude's code execution sandbox, its Files API) is not abstracted or given a neutral name here: a service that asks models (the llm service of the remote backend, `@aws_oa/_doc_page_llm/llm_contract.md#what-one-provider-does-of-its-own`) passes it through, **in that provider's own words**, whenever that provider serves the call:

```text
a request      x_provider: { "<the name of the provider>": { … its own parameters } }   (requestGet of a session)
               a part for another provider than the one serving the call is refused (providerMismatch)
a completion   x_provider: { "<its name>": { … what the OpenAI shape cannot hold } }
               kept as it came in meta.x_provider of the answer, for the host to read
its apis       providerList[].apiList of the models a harness lists; asked by
               harness.providerApiCall(provider, api, params, { keyChoice }), or store.providerApiCall(provider, api, params)
```

- **The files an answer brought** are kept before the answer is told whole: a session given `answerFileListGet` hands it each completion, with `fileKeep` of its store of the log; the host reads what the provider said, fetches the files, keeps them where the log keeps files, and answers `{ attachList, failList }`. The answer then names them in `meta.attachList` (kept, never their bytes), the list draws them under it, and a log copied elsewhere (a public link of a conversation) carries them as any file of a message. What was not kept is said in `session.fileMessage`.
- **Claude's own, as a page asks for it**: `comp-mdx/claude/claude-sandbox.js`, named as Claude's and nothing else's. `claudeProviderIs(provider)` (a provider of the Claude API that reads its files back), `claudeCodeRunRequestBuild(providerName)` (the part that gives Claude its sandbox: `{ x_provider: { [name]: { tools: [code execution] } } }`, for `requestGet`), `claudeSandboxFileKeep({ completion, providerApiCall, fileKeep })` (each file the sandbox made read back by `fileGet`, kept by `fileKeep`, removed at Anthropic by `fileRemove`: what `answerFileListGet` answers).

  ```js
  const session = store.sessionCreate({
    requestGet: () => (isCodeRun && claudeProviderIs(store.providerSelected) ? claudeCodeRunRequestBuild(store.providerSelected.name) : {}),
    answerFileListGet: ({ completion, fileKeep }) => claudeSandboxFileKeep({ completion, providerApiCall: store.providerApiCall, fileKeep }),
  });
  ```

- **Claude asked from the page** (`direct/`) does the same in the browser: the part `x_provider.claude` put into the Messages request, what an answer that ran code holds beside the completion (`x_provider.claude`: `container`, `server_tool_blocks`, `file_ids`), the container kept in `x_replay` for a later turn, a turn Claude paused on its side gone on with, and `harness.providerApiCall('claude', 'fileGet' | 'fileRemove', { fileId })` over the Files API (`claudeFileApiBuild`; not checked against the API from a browser).

## Conversations kept

`comp-mdx/conversation/`: a conversation is **there again after the page was closed**, one is **taken up again** from the list of those kept, and one is **deleted** when the person says so. A session keeps one log; a **keeper** keeps many conversations, each a head (what a list shows of it) and a log.

<!--renderComp=DiagramText-->
```text
 the panel                                the store                         a keeper
┌─────────────────────────────────────┐   ┌───────────────────────────┐   ┌────────────────────────────┐
│ [▢ Draw Kanto as a map     ⌃⌄] [✎] │   │ ConversationListStore     │   │ a service, for the account │
│   ✓ Draw Kanto as a map          ⋯ │──►│   list, currentId         │──►│   harness.conversations    │
│     12-11 14:03 +09 · 14 messages  │   │   session (of the one     │   │ or the browser             │
│     Color the northern blocks    ⋯ │   │   open: its log at the    │   │   conversationKeeper-      │
│   Kept in this browser only.       │   │   keeper)                 │   │   BrowserCreate({ name })  │
└─────────────────────────────────────┘   └───────────────────────────┘   └────────────────────────────┘
```

### A keeper

```text
keeper = {
  id                 where it keeps, as a short text ('browser:my-app', 'service:my-app'): the
                     conversation a person had open is remembered under it
  isReadOnly?        what it lists is only read here: nothing is made, changed or removed through it
  isFileKept?        the stores of its logs keep files (fileKeep, fileUrlGet)
  list()                          -> data: { conversationList }      the latest touched first
  create({ title?, model? })      -> data: conversation
  update(id, { title })           -> data: conversation
  remove(id)
  logStoreGet(id)                 -> the store of its log, as a session takes it
  sessionOptionGet?({ conversationIdGet })   what a session of the keeper's own harness is made with
                                             beside the log (a service: its completions name the conversation)
  fork?(id, { entryId, title? })  -> data: conversation: a branch (below)
}
conversation = { id, title, timeCreated, timeUpdated, messageCount, model?, forkOf? }      times in unix ms
```

- **A harness of a service that keeps conversations brings one** (`harness.conversations`, handed on as `store.conversationKeeper`): kept for the account, there again on every device it signs in on.
- **A page without such a service keeps them in the browser** (`conversationKeeperBrowserCreate({ name })`): in its IndexedDB, a database per `name`, an entry a row (a log is appended to, never rewritten; its pictures stay in their entries). For whoever uses that browser, and only there. A browser that gives no database keeps them in memory, and says so (`isVolatile`).
- `conversationKeeperCreate({ id, table })` is a keeper over any table of rows (heads and entries); the browser's is that, over IndexedDB.
- **A conversation is only added to**, so a keeper has no way to change or drop an entry: a log is appended to, and a conversation removed whole.

### The store, and its control

```js
const conversations = new ConversationListStore({
  keeperGet: () => (agent.status === 'ready' ? agent.conversationKeeper ?? keeperBrowser : null),   // read in a reaction
  sessionMake: (option) => agent.sessionCreate({ systemText, toolList, contextTextGet, resumeHint, ...option }),
  storageKey: 'my-app.assistant.conversation',
});
<AssistantPanel data={{ store: agent, conversations }} config={…} />
```

| what a component reads (observable) | |
| --- | --- |
| `list` | the conversations, the latest touched first |
| `currentId`, `current` | the one open (`''`, `null`: a new one) |
| `session` | the session of the one open: its log at the keeper |
| `status`, `message`, `busy` | `idle`, `loading`, `ready`, `error`; what is being asked for one conversation |
| `isReadOnly` | the keeper only reads |

`open(id)`, `startNew()`, `remove(id)`, `rename(id, title)`, `refresh()`.

- **A new conversation is kept from its first message on.** Until something is said there is nothing to keep: the conversation is made at its keeper when its first entry is written (or its first file kept), and named after the first words said in it.
- **The conversation open is remembered** per keeper, in the browser: the page opened again shows the conversation it showed, read back from its keeper, and the next message [takes it up again](#a-conversation-taken-up-again).
- **Another keeper begins again**: `keeperGet` is followed, so a page whose account changes lists the conversations of the new one.
- `ConversationControl` (what `AssistantPanel` draws for `data.conversations`): a button naming the conversation open and, under it, those kept, each with when it was last talked in and how long it is; a field to find one from 8 on; **New conversation** beside it. The ⋯ of a row and a right click on it offer **Rename…** (typed in the row, saved once) and **Delete…** (asked in the row). Under the list, where they are kept. Who only reads is offered neither, and no new one.

### Branches are reserved

Going on differently from an earlier place (another answer, a message said otherwise) is a **new conversation** whose log is the first's up to there ([a session](#a-session): `entryListBranchGet`), its `forkOf` naming where it came from. A keeper that can make one has `fork`: both keepers here do. **No control of this folder offers it yet**: the shape is here so that offering it changes no keeper and no kept conversation. (The message list has the actions for a host that makes branches itself, `config.isBranchOffered`.)

## Languages

`comp-mdx/word/`: every text a person reads of the package (a button, a title, a state, why something cannot be done) is written in English and goes through `aiWord`. **The package chooses no language: the page that shows it says which one is shown**, and the package draws its words in it from a dictionary of its own (English as written, Japanese in `ai-word-ja.js`).

```js
import { aiLanguageSet } from '@react-doc-package/ai-utils/comp-mdx/word/ai-word.js';
aiLanguageSet(() => myLanguage.code);     // read when a text is drawn: a function reading an observable is followed
```

- A text a language does not hold is drawn as written, and `aiWordMissingList()` says which were. `ai-word.test.js` fails on a text of the sources without its Japanese, on a translation that lost a place of its text (`{count}`), and on an entry no source gives.
- `aiWordSet((text, valueByName) => …)` is for a page that words the package itself, in place of the dictionaries.
- **What is said to a model is not a word of the package**: the answer of a tool, why a call was not run, the note of a conversation taken up again stay as written, in English, whatever the person reads. So does what a service answered, and what a host hands in (`config.emptyText`, the words of a confirmation), which the host says in its own language.

## A picture of the page

`comp-mdx/shot/`: an assistant that works in an app has to **see** what the person sees, and the person has to be able to **point** at a place of it. Both are a picture of what the page draws.

| who takes it | how | what the model gets |
| --- | --- | --- |
| **the model**, by a tool of the host (`…Screenshot`) | the tool answers `toolAnswerBuild(value, [{ url, name }])` | the picture, and beside it in words what it shows and where its things stand in it |
| **the person**, by a button of the box (`config.actionList`: the whole thing, what is in view, a part they drag out) | the host puts it with the message: `boxStore.assetTake(file, 'over', { note })` | the picture, and in front of it the `note`: what it is a picture of |

- **Where the picture comes from is the app's.** An app that draws from data of its own (a map, a diagram) makes its pictures from that data, with whatever helps a model read off a place (a grid, numbers on a frame). An app whose work is elements of the page (a document on its sheet) takes them from the page: `dom-shot.js`.
- **`dom-shot.js`**: `domShotCanvasBuild(element, { skipSelector })` draws an element once, whole, on a canvas (`html-to-image`, loaded when a picture is first taken), leaving out what only the person at the page needs (`skipSelector`: handles, buttons of a row); `domShotCut(drawn, { rect, widthAsked })` cuts a part of it as a png, no side longer than a model reads at full size (1568 px). A tall element is cut into **pieces, top to bottom** (`domShotSliceListGet`, at the places between its parts), so its words stay as large as drawn. `domShotBoxListGet(element, selector, idGet)` says where its things stand (its parts, its cells), and `domShotBoxPlace(box, shot)` places one in a picture: the tool answers them beside the picture, in px of the picture, so *the box at the lower right* is a thing the model can name by its id.
- **A picture is drawn from the styles the page computed**, each element as tall as its own box. So what a picture is taken of should hold its spaces inside its boxes: a gap that is the margin of a last child falling through the lower edge of its parent (margins collapsing) is in no box, and is lost in the picture, with everything under it drawn higher than the page draws it. A container that holds it (`display: flow-root`) stacks the same on the page and draws right in a picture. Compare a picture with the page once when an app first takes them.
- **A part dragged out** (`AreaPick`): while it is asked for, a layer lies over the window; a drag that begins on the element draws a frame, and letting go hands the part (`onEvent('pick', { rect })`, client px; `domShotRectOfClient` makes it px of the element). Esc, or a press beside the element, gives up. The app under the layer takes no press meanwhile.

  ```jsx
  {store.areaPick ? <AreaPick data={{ elementGet, boundGet }} config={{ hint: t('Drag over the part to put into the message · Esc: give up') }} onEvent={(type, { rect }) => store.areaPickEnd(type === 'pick' ? rect : null)} /> : null}
  ```

- **The note of a picture** (`assetTake(file, place, { note })`) is what the host says of it to the model, in English: what it is a picture of, which part, the ids of what it shows. It is read in front of the picture (a text part of the message), kept with the entry (`meta.attachList[].note`), and not drawn in the box: the person sees the picture.

## Where the panel stands

`comp-mdx/place/`: an assistant works **with** an app, so its panel stands where both are seen: beside what it works on, or floating over it. `AssistantDock` is that place, `AssistantPlaceStore` the person's choices of it (shown or not, beside or floating, how wide), kept in the browser.

<!--renderComp=DiagramText-->
```text
 beside (side)                            floating (popup)
┌ the app ───────────┐ ┌ the panel ───┐   ┌ the app ───────────────────────────┐
│                    │ │ head [b|f] x │   │              ┌ Assistant [b|f] x ┐ │
│ what the           │ │              │   │ in use under │                   │ │
│ assistant works on │ │              │   │ the panel    │                   │ │
└────────────────────┘ └──────────────┘   └──────────────┴───────────────────┴─┘
                       ^ its left edge is dragged: its width
```

```jsx
<div className="my-app-row">                       {/* a flex row */}
  <main className="my-app-main">…</main>           {/* flex: 1 1 0; min-width: 0 */}
  <AssistantDock data={{ store: place }} config={{ title: 'Assistant', panelId: 'myAssistant', mainWidthMin: 520, className: 'my-app-assistant' }}>
    {({ placement, headTrailing }) => <AssistantPanel data={{ store, session }} config={{ title: placement === 'side' ? 'Assistant' : '', headTrailing }} />}
  </AssistantDock>
</div>
```

- **Beside**: a column of the row, last in it, as wide as its left edge was dragged (kept); the row gives the rest to what stands before it.
- **Floating**: the page's dialog, **modeless** (`PanelPopup isModeless`, [the panel contract](../../../main/doc_page_impl.md#the-panel-contract)): moved by its head, resized by its edges, nothing dimmed, and the app in use under it; only its button closes it. The switch of the placement stands in its head, beside its own buttons.
- **The row is measured**: where it leaves what stands before the dock less than `mainWidthMin` beside a panel of the least width, the panel floats whatever was chosen, and the switch, greyed, says why.
- The dock draws nothing while the panel is hidden (`store.isOpen`); the host shows and hides it with a control of its own (`store.toggle`), and opens it when a tool waits for the person.
- `config.className` is the host's, on the column and on the dialog: its look, and the variables of the page it wants otherwise there.

## Common tools

`comp-mdx/tool/`: tools any conversation may have, whatever the app it is held in. The first are those of **drawing**: the model draws by writing a React component, which the page renders where the call stands in the conversation, and registers components of its own to draw with again by their names.

```js
const kit = commonToolKitCreate({ entryListGet: () => session?.entryList ?? [] });   // tool/common-tool.js
// the session: toolListGet: () => [...kit.toolList, ...toolsOfTheApp], contextTextGet: () => kit.contextTextGet()
// a list that only reads a conversation (no session tools):  <ChatMessageList config={{ toolList: COMMON_TOOL_VIEW_LIST }} />
```

| tool | what the model does with it |
| --- | --- |
| `componentDraw({ code, title? })` | draws: a component that takes **no props** and draws itself (its data in its code), ending with `export default function Drawing() { … }` |
| `componentRegister({ name, code, description, example? })` | registers a component that **takes props**, to use by its name in later drawings and in other registered components: what is drawn more than once is written once |
| `registryList({ kind?, name? })` | what is registered: names and descriptions; one by name with its code |

- **What the model is told** is in the descriptions of the tools: JSX, no import (React, its hooks and the registered components are in scope), no network, the width of the chat column, the look of the page as CSS variables (`var(--text)`, `var(--accent)`, …), light or dark following the page.
- **A tool checks before it answers**: that the code reads (else the line and column), that every element of a capitalized name is declared in the code or registered, and that it draws, once, in a frame out of sight (what it threw, in which component; a loop running too long; the frame going to another address). Whatever fails is answered as an error, in words the model fixes it by; nothing failed is registered.
- **What is registered is said with every message** (`kit.contextTextGet`, one line a thing: its name and its description), so a conversation taken up again knows its components.

### Drawing a component

In the message list a drawing **stands where its call stands**, not as a row of a tool: its title, the registered components it uses, **Code** (what the model wrote, under it) and **Larger** (the drawing in the page's dialog). One that failed says why, plainly, where it would stand; one that throws later (a press, a timer) keeps its place and says so under it; one wider than its place scrolls sideways and says so. A component registered is one row (its name, what it draws); open, it is drawn with the example it was given, and its code is under it. A drawing is made when it comes near the sight, and stays made.

- **It draws with what was registered BEFORE it** in the log (`registryAtCall`): a name registered again later changes nothing drawn before.
- **The same for whoever reads the conversation**: a room of a public link draws it as the page of its owner does, the views being those of the tools (`COMMON_TOOL_VIEW_LIST`).

### Things registered in a conversation

`comp-mdx/registry/`: **the registry is read from the log of the conversation, never kept beside it.** A registration is a call of the register tool of a kind whose answer took it: the tool checks what it is given and, taking it, answers with a mark (`registryAnswerBuild`: `{ registered: { kind, name }, … }`); what is registered is what the call was asked with. So it is wherever the log is:

| | |
| --- | --- |
| kept | by whoever keeps the conversation (a service, an item of an app, the browser), as the log is |
| removed | with the conversation |
| a branch | has what was registered before the place it goes on from (its log is the first's up to there) |
| a reader of a shared conversation | reads the same registry, from the same log |
| taken up again | the same: the log was read back |

- **Not counted**: a call its tool refused (it answered an error), one the person declined, one never answered, a mark in the answer of another tool than the kind's own.
- **A name registered again stands for the new thing from that place on**; each place of the log reads the registry as it was there (`registryRead(entryList, { kindList, endIndex })`).
- **General**: an entry is `{ kind, name, value }`, and a kind is `{ kind, registerToolName, entryRead(args), lineGet(item) }` (`COMPONENT_REGISTRY_KIND` is the first). Another kind of thing is one such kind and its tools, nothing else.

### The frame a drawing runs in

`comp-mdx/sandbox/`: **code a model wrote never runs in the page.** The pages of products share one origin and keep their sessions in its storage, and a shared conversation is opened by visitors: a drawing runs in an iframe of its own.

- **The frame** is `sandbox="allow-scripts"` and nothing else: no `allow-same-origin`, so its origin is opaque, none of the page's (its storage, its cookies, the key of a person, its document are out of reach); no forms, no popups, no dialogs, no navigation of the page.
- **Its document says by a content security policy that nothing outside it is asked for**: no fetch, no XHR, no socket, no picture, font or style of an address (data: and blob: pictures are its own). A peer connection and frames within it, which no address rule stops, are taken away before the drawing runs; a link goes nowhere.
- **No rule of a browser stops a frame going to another address itself.** The plain ways of it are refused when the code is read (the global `location`, `window.open`, a refresh, …); the page sees a frame that went all the same load a second document, takes it away and says so. Such a frame carries nothing of the page or of the person: only what the drawing itself holds.
- **The page transforms the code** (`draw-transpile.js`: JSX made `React.createElement` calls, by acorn and estree-util-build-jsx, a text transform, nothing run) and writes it into the frame's document with **the runtime: Preact 10 with its hooks and its compat**, which gives React by its names (`sandbox/runtime/`, its scripts kept as text with Preact's licence, written into every frame: the frame reaches no address to load them from). Each loop that does not wait gets a clock and throws past 1.5 s.
- **The frame says to the page only by `postMessage`**: its size (it is as wide as its place and as high as what it draws), drawn, or what it threw. The page reads numbers and words of it, from that frame's window with its key, and nothing else.
- **The look of the page** is handed to the frame as values of its CSS variables (`--text`, `--text-muted`, `--line`, `--background`, `--surface`, `--surface-muted`, `--accent`, `--accent-text`, `--danger`, `--font`), read where the drawing stands (`sandbox-theme.js`) and handed again when the page turns light or dark; the frame's background is transparent. Its face is the page's where the system has it.

## The chat box, the message list, the panel

`comp-mdx/chat/`: what draws a session. Written with the editing kit of the page (its typing surface, its slash, its tokens), never a text field of its own. Each takes `{ data, config, onEvent }`, and knows nothing of where the model is: [Chat panel, demonstrated](./demo.md) runs them on a model that answers by a script.

<!--renderComp=DiagramText-->
```text
┌ ChatPanel ─────────────────────────────────────────────────────────────┐
│ head                          optional: a title, the name of a model   │
├────────────────────────────────────────────────────────────────────────┤
│ ChatMessageList               the log, and what is happening now       │
│                               takes the room that is left; its inside  │
│                               scrolls, and follows the latest          │
├────────────────────────────────────────────────────────────────────────┤
│ ChatBox                                                                │
│   [img·in text] [png·clip] [txt·clip]    over the text: every asset of │
│                                          the message, a square each    │
│   compare {{Getting started}} with       the text: words, and tokens   │
│   {{image.png}}                          (a thing referred to, a       │
│                                          picture pasted)               │
│   [+] [☑ / menu]  Enter sends …  [Send]  its foot                      │
└────────────────────────────────────────────────────────────────────────┘
```

### The chat box

`ChatBox`: where the person writes a message. Its text is a **cell** of the [cell editing kit](../../../main/doc_page_impl_edit_cell.md) (`useCell`, typed in `CellEdit`): words, with tokens among them. A token of the box is written `{{name}}` and names one thing the box keeps while the message is written: something the message refers to, or an asset standing in its line.

**Referring to a thing.** The host gives sources of things to refer to (`referenceSourceList`). Typing `{{` and a part of a name, or `/ref` and a part of a name, lists what every source answers for it, in the order of the sources; Enter, Tab or a click puts the chosen one into the text as its token, and it is handed in `refList`. A source is asked once for each text typed and its answer is kept while the message is written; one that answers later is listed as still searching until it does. The token kinds of the page can be taken too (`tokenIdList`): with `nav/link`, `/link` refers to a document of the page; with `object/view`, `/object` to an object of its registry. Such a token is handed as a thing of the kind of its token kind (`link`, `object`).

**The slash** is the slash of a document ([Slash commands](../../../main/doc_page_impl_edit_slash.md#beyond-the-document-editors)): its menu, its keys, its switch (in the foot of the box). Its actions are those of the box and no other: `/ref`, the commands of the host (`commandList`: each an action without a parameter, so Enter on `/clear` runs it and its slash text goes), and what the token kinds taken from the page are typed with.

**The assets of the message** are one row over the text, whatever way they came in: a small square each, one size whatever it holds (a picture as its thumbnail, a file as its kind and the end of its name), reading or read. An asset stands in one of two places, told apart on its square:

| where it stands | how it comes there | on its square | what the model reads |
| --- | --- | --- | --- |
| **in the text** | pasted, or dropped on the text (where it is let go) | the color of a token, a caret mark | the picture where its token stands, a text file as its words there |
| **with the message** | dropped on the row (or anywhere on the box but the text), chosen with the button of the foot, put in by the host | a clip | in front of the words |

- **An asset in the text is a token** where it stands. Its label is **paint on the words of the token** (a ground and a color, by the highlight registry of the browser), not an element in the text: the line is as high as any other, and nothing moves when a label appears or goes. Backspace right after it, or Delete right before it, takes it out whole (Undo brings it back, and its square with it). A file that is neither a picture nor a text has no place in the words and goes with the message. Words copied together with a picture of them (a table of a spreadsheet) are pasted as words.
- **The square and the token are one thing.** Pointing at a square marks its token in the text (its name drawn strong), and pointing at a token marks its square.
- **A press shows it**, on its square or on its token: floating over the box (the top layer, kept in the window; never under the box past the window, and nothing in the page moves): the picture as large as the window lets it be (a text file, its words), its name, kind, size and pixels, where it stands, and what can be done: **Out of the text** (kept with the message, its token gone) or **Into the text** (its token written where the caret is), and **Remove**. Escape, its button or a press beside it close it. A thing referred to shows the same way, over its words (its name, its kind, where it is, Remove).
- **Files dragged over the box**: the row is shown (empty, it says where to let go), the part under the pointer is outlined, and the row says what letting go does there.

**What is taken.** An asset is taken when its type is among `attachAccept` and its size within `attachSizeMax`; a picture is first made smaller, to `imageSizeMax` on its longest edge, and measured then. A text file is read up to `textSizeMax`; a longer one goes as a file (its name alone). What is refused is said in the box, with the reason.

**Sending.** Enter sends, Shift + Enter breaks the line; Enter that ends a composition of an input method sends nothing, and while a thing is being completed Enter is the completion's. A box that is not in use (`isDisabled`) says why in its foot; while a turn runs (`isRunning`) the send control is Stop. The typing area grows with its lines to a limit, then scrolls inside.

```text
data.store                 optional: the state of the box (ChatBoxStore), kept by whoever wants what is
                           being written to outlive the component
config.placeholder         shown while nothing is typed
config.referenceSourceList [{ kind, label, search(queryText) -> [{ id, label, detail? }] | a promise of them }]
config.commandList         [{ name, label, description, run() }]
config.tokenIdList         the token kinds of the page taken beside the box's own ([] when absent)
config.isDisabled, disabledReason
config.isRunning
config.attachAccept        mime prefixes (['image/', 'text/']); '*': any type (the default)
config.isAttachOff         words alone: no button for a file, and a file pasted or dropped is
                           refused, said in the box (a box of somebody without an account)
config.actionList          what the host lets a person put in beside a file: [{ id, icon, title, isDisabled?,
                           reason?, onPress(event) }], each a button of the foot (a picture of what the
                           person looks at). the host puts what it made into the box (store.assetTake)
config.imageSizeMax        pixels, 1568        config.attachSizeMax   bytes, 4 MB
config.textSizeMax         bytes, 256 kB       config.isFocusedInitial

onEvent('submit', { text, partList, attachList, assetList, refList, textPartList })   the message; the box is emptied
onEvent('stop', {})                                          the running turn is to stop
```

What `submit` hands is what a session sends ([What the person sends](#what-the-person-sends)): in `text` a token is the name of its thing; in `partList` a picture of the line is an `image_url` part where it was typed.

### The message list

`ChatMessageList`: the log of a session (`data.session`) and what is happening now.

- **A message of the person** is drawn as they made it: the words they typed, never the message the model reads, which holds more in front of them (what was true then, what a reference resolved to). **Where a token stood, a label** (`meta.textPartList`): an asset in the text, a thing referred to, as the box drew them. Under the words, **every asset of the message**, in the order put in (`meta.attachList`), as the person chose to see them: **small squares** (the default; a picture as its thumbnail, a file as its kind), **large** (a picture as wide as the message lets it, a file as a chip), or **a list** (a chip each: name, size). The choice is one for every message, kept in the browser, switched beside any message that has some (or fixed by the host: `config.assetView`). Pointing at a label marks its asset, and back; a press on either shows it floating, with Open and Save. A message somebody else wrote (`meta.author`: who joined the conversation from elsewhere) says who, beside when. A log of before (assets put with the message listed alone) is drawn from its parts.
- **Nothing moves when a picture arrives.** Every asset of a message is drawn in its frame from the start: a square, a chip, or a large picture in the shape its size says (`width`, `height` kept with it); a picture an answer brought in a frame of one shape. A picture is shown from what the page holds of it when it was sent from here, else from where its keeper says.
- **A message being sent stands at once.** A session keeps the pictures and files of a message before the message stands in its log (a service puts them in a bucket: a while). Meanwhile the list draws what the box handed (`data.pending`, given by the panel) as the message it will be, its pictures from the page, saying it is being sent; the message from the log takes its place, of the same size.
- **A picture or a file kept as a file** is shown from where its keeper says (`session.fileUrl`): a quiet frame of the same size while that is asked, `a picture, kept no more` (a chip struck through) where it is gone. A click on a picture opens it whole; a click on the chip of a file saves it under its name.
- **The files an answer brought** (`meta.attachList` of an answer: what a provider's servers made for it, kept as files by the host) stand under its words, as a person's stand under theirs: a picture drawn as a picture (larger than one a person put in; a click opens it), any other file as a chip (a click saves it), each shown from where its keeper says. While the host keeps them, the answer being written says so (`Saving the files of the answer`).
- **An answer** is its words drawn as light Markdown, then the tools it called, then, small, when it was written, **the model that wrote it as a tag** (its name where the host gives one, `config.modelLabelGet`; the assistant panel gives the names the service lists), the key it was asked with where the service said (`key: Team`), the model that answered in its place where another did (`answered by …`: a refusal handed on), and its token counts. The model may change from one answer to the next: each says its own. One that was stopped says so.
- **A message, branched**: where the host offers it (`config.isBranchOffered`), the ⋯ after a message and a right click on it offer **Branch from here** (a conversation going on from this message, keeping it) and, on a message of the person, **Edit in a branch** (one going on from before it, its words in the box): `onEvent('branchRequest', { entryId, mode: 'keep' | 'edit', text })`. The host makes the branch (an app as a chat of its own; a service by `conversationFork`); the conversation shown stays as it was.
- **A tool** is a row with its name and its state (waiting, waiting for you, running, done, failed, declined, not run); one that failed says why on its row. A click on the row shows, under it, what the tool was asked with and what it answered. **A picture a tool answered** (a screenshot the model took) stands under its row, small; a click enlarges it.
- **A tool that brings a view draws its calls itself**, where its row would stand (`view` of a tool: a drawing, [Common tools](#common-tools)). The list takes the tools of `config.toolList`, else those of the session itself, and hands a view `data: { tool, state, entryList }`: the call as a row has it, its state, the log. A view that throws leaves the row in its place.
- **A tool that waits for the person** (`session.confirmPending`) is asked about at the end of the list: what is about to happen, in the words its tool gave, and two buttons, one that lets it run and one that does not ([Asking first](#asking-first)).
- **While a turn runs**: what the model says of its reasoning (its last lines; a click shows all of it, and it goes when the answer is whole), the answer so far in the same drawing, the tools being asked for, and a quiet line while nothing has arrived yet.
- **After it**: why a turn failed (`statusMessage`) stands at the end, with nothing above it lost; a log that was not kept says so, and why (`logMessage`).

**The Markdown of an answer** is parsed and drawn by the page's own Markdown pipeline, as elements, and read narrower than a document, since a model is not an author of the page: raw html and formulas stay the words they are written as, a picture is a link naming it (its address is never asked for by the reader's page), a link opens an address of the web or of mail only, and nothing of it is a link of the page.

**Scrolling.** The list is as high as the place it is given and scrolls inside. It stays at the latest while the reader is there; once they scroll up it stays where they are, and a control to go back to the latest floats over its foot. `config.emptyText` is what it says while the conversation is empty.

### The panel

`ChatPanel`: the two together for one session, filling the height of its place: an optional head (`config.head`), the list, the box.

```jsx
<ChatPanel
  data={{ session }}
  config={{ head, emptyText, placeholder, referenceSourceList, commandList, isDisabled, disabledReason, attachAccept }}
  onEvent={onEvent}
/>
```

What the box hands is sent to the session (`session.send`) and drawn at once, until it stands in the log ([the message list](#the-message-list)), Stop stops its turn (`session.stop`), and while the log is being read the box is not in use, and says so. Any other event of its parts is passed up. `data.boxStore` keeps what is being written when the panel is drawn again elsewhere.

### The context ring

A conversation is sent whole with every request, and a model reads only so much at once (its **context window**). How much of it the conversation fills is a **ring** in the foot of the box, before the send control (`ChatContextRing` of `chat/ChatContext.jsx`, put there by the panel through the box's `config.footExtra`): the part filled drawn round it, amber from 70 %, red from 90 %. A press shows the figures, floating over it:

- **how much now**: the share, and the tokens of the window; what the last request read (and of it, what came from the model's cache), what its answer added, what is left, and what the first request read (the system text, the tools, the first message);
- **the conversation in all**: the requests asked, and the tokens read and written by all of them (each request reads the whole conversation again: what was paid for);
- the model; near full, what to do (a new conversation); and that the figures are those of the last answer that said its counts (what was said since is not in them yet).

The figures are the counts the answers said (`meta.usage`, `chat/chat-context.js`: `contextUsageBuild`, pure). **The window is the model's, as the service lists it** (`contextWindow` of a model of `modelList`: a provider says it of its models, [the llm service](@aws_oa/_doc_page_llm/llm_provider_contract.md#what-a-provider-says-it-is)); the assistant panel gives the window of the model chosen (`config.contextWindow`, `contextModelLabel`). A model whose window is not said has a ring that draws no share, and figures without one. `isContextShown: false` leaves the ring out.

## Files

```text
doc-package.yaml, package.json     the package
.doc-page/                         its doc page: the entry, the source, the side panel
doc/README.md, doc/demo.md         this document; the chat panel demonstrated
comp-mdx/agent/                    agent-message.js, agent-loop.js, AgentSession.js, agent.test.js;
                                   agent-file.js: the files of a log (what a message keeps as files, where a
                                   list shows them from); agent-resume.js: a conversation taken up again
                                   (when, what the model is told, the calls nothing answered)
comp-mdx/conversation/
  conversation-keeper.js           what a keeper is; a keeper over a table of rows; a table in memory
  conversation-keeper-browser.js   the keeper of a page without a service: the IndexedDB of the browser
  ConversationListStore.js         the conversations listed, the one open and its session
  ConversationControl.jsx, Conversation.css   the control of the head of a panel
  conversation.test.js             the keeper, the store, a conversation taken up again
comp-mdx/word/                     ai-word.js: the words of the package in the language the page shows;
                                   ai-word-ja.js: Japanese; ai-word.test.js
comp-mdx/chat/
  ChatPanel.jsx                    the panel
  ChatMessageList.jsx              the list; ChatMarkdown.jsx, chat-markdown.js: the words of an answer;
                                   chat-message.js: what is drawn of an entry (a message of the person,
                                   the state of a tool, token counts)
  ChatBox.jsx, ChatBoxStore.js     the box and its state; chat-token.jsx: its token kind, /ref, the
                                   commands; chat-token-paint.js: the labels of its tokens;
                                   chat-box-part.js: what it hands, the assets of a message; chat-asset.js:
                                   an asset taken, read, made smaller
  ChatContext.jsx                  the ring of the context a conversation fills, and its figures; chat-context.js:
                                   the figures, from the counts the answers said
  ChatAsset.jsx                    the assets drawn: a square of the box, the assets of a message (squares,
                                   large, a list) and the switch between them, one shown floating;
                                   chat-asset-local.js: what the page holds of what it sent, the choice
  ChatChip.jsx, Chat.css           the chips; the styles
  *.test.js                        chat-asset, chat-box-part, chat-message, chat-markdown
comp-mdx/service/
  AgentServiceStore.js             the store of a service: the instance, the harness, the models, the key
                                   choice, the keys kept at the service and the key groups
  AgentServiceBar.jsx              its bar; AgentModelSelect.jsx: the model chosen; AgentKeyControl.jsx: the
                                   key, chosen; AgentKeyDialog.jsx: Manage keys; agent-service-view.js:
                                   what the bar draws of the store (the models by provider, what a
                                   service not reached offers, the words of a key chosen)
  AssistantPanel.jsx               the chat panel with the bar as its head
  AgentService.css, *.test.js      the styles; AgentServiceStore, agent-service-view
comp-mdx/claude/
  claude-sandbox.js                Claude's own as a page asks for it: its sandbox in a request, the files it made
                                   read back and kept; claude-sandbox.test.js (with the files of an answer in a
                                   session and a list, the provider apis of a store, Claude asked from the page)
comp-mdx/direct/
  claude-direct.js                 Claude asked from the page: the request, the chunks, the completion, a failure;
                                   Claude's own part and the files of its sandbox (claudeFileApiBuild)
  claude-direct-harness.js         the harness made of it, which the store of a service takes in place of a service
  claude-direct.test.js            the mapping, a turn on a scripted SDK, the store on the harness
comp-mdx/confirm/
  AgentConfirmStore.js             what is asked about first: kinds, the person's choices, what is enforced
  AgentConfirmControl.jsx          the policy as one control; agent-confirm.test.js
comp-mdx/shot/
  dom-shot.js                      a picture of an element of the page: drawn once, cut into parts and pieces;
                                   where its things stand in it; dom-shot.test.js
  AreaPick.jsx, .css               a part of the page dragged out by the person
comp-mdx/place/
  AssistantPlaceStore.js           shown or not, beside or floating, how wide: kept in the browser
  AssistantDock.jsx, .css          the place: a column beside the app, or the page's modeless dialog
comp-mdx/tool/
  common-tool.js                   the kit of the common tools: tools, views, the line of what is registered
  tool-component.js                componentDraw, componentRegister, registryList, the kind component
  component-program.js             a code and what it uses of the registry, made what a frame runs
  ComponentDrawView.jsx, Tool.css  a drawing and a component registered, in the message list
  tool.test.js
comp-mdx/registry/
  registry.js                      what is registered, read from the log; registry.test.js
comp-mdx/sandbox/
  draw-transpile.js                JSX made JavaScript a frame runs (imports, the component, loop clocks)
  sandbox-document.js              the document of a frame: its policy, the program, the script that draws
  sandbox-runtime.js, runtime/     Preact, its hooks, its compat, as text (its licence beside them)
  sandbox-theme.js                 the look of the page, as the variables of the frame
  sandbox-check.js                 a program drawn once out of sight: whether it draws
  SandboxFrame.jsx, Sandbox.css    a program drawn where it stands; sandbox.test.js
comp-mdx/demo/                     ChatPanelDemo: the panel on a scripted model (demo-model.js);
                                   AssistantPanelDemo: the assistant panel on a scripted service (its
                                   keys and one key group in memory: demo-service.js)
                                   (demo-service.js)
```
