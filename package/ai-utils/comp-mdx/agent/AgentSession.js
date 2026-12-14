import { makeAutoObservable, runInAction } from 'mobx';
import { CODE_STOPPED, agentTurnRun } from './agent-loop.js';
import { ROLE_ASSISTANT, ROLE_SYSTEM, ROLE_TOOL, ROLE_USER, contentImageListGet, contentTextGet, usageAdd } from './agent-message.js';
import { FileUrlStore, contentFileKeep, messageFileKeep } from './agent-file.js';
import { logCallOpenListGet, resumeStateGet, resumeTextBuild } from './agent-resume.js';
import { aiWord as w } from '../word/ai-word.js';

// A conversation with an agent as a page keeps and draws it: the log of what
// was said, and what is happening now. The turns are run by the loop
// (agent-loop.js); where the model is, and where the log is kept, are handed in.
//
//   new AgentSession({
//     complete,            (request, { onChunk, signal }) -> { code, message, data: completion }: one
//                          chat completion (agent-loop.js says what it is). whoever makes the session
//                          knows where the model is asked
//     logStore,            where the log is kept: { load() -> { code, message, data: { entryList } },
//                          append(entryList) -> { code, message }, clear?() -> { code, message },
//                          fileKeep?(file), fileUrlGet?(urlList) } (agent-file.js: the files of a log).
//                          absent: kept in memory, gone with the session
//     toolListGet,         () -> the tools of a turn, read when it starts (toolList: the same, fixed).
//                          the same tools, in the same order, through a conversation
//     systemTextGet,       () -> the system text of the conversation (systemText: fixed): read ONCE,
//                          when the first turn starts, and sent first with every request as it was
//                          then. it is no entry of the log. what changes from turn to turn does not
//                          belong in it (below)
//     contextTextGet,      () -> what is true now and was not before (what the person looks at now),
//                          read when a turn starts and sent with the message of the person, in front
//                          of what they typed. kept with that message: it is what was true then
//     requestGet,          () -> what every request of a turn carries beside its messages and tools:
//                          { model, temperature, max_tokens, … } (request: fixed)
//     referenceResolve,    (reference) -> { code, message, data: { text } }: what a thing the person
//                          referred to is, as words for the model
//     confirmAsk,          ({ call, confirm, signal }) -> { isAllowed, message? }: the person asked
//                          whether a tool may run (agent-loop.js), by the host itself. absent: the
//                          session asks (confirmPending below), and whatever draws it answers
//     resumeHintGet,       () -> what the host adds to the note of a conversation taken up again
//                          (resumeHint: fixed): what is to be looked at again in its app, and with
//                          which tools (agent-resume.js). resumeGapMs: the pause from which the same
//                          page says that time passed (30 minutes; 0: never). resumeTextGet(state):
//                          the whole note, by the host
//     isReadOnly,          a conversation that is only read here (somebody else's, or one a reader
//                          may not add to): load() reads it, send() is refused, nothing is written
//     answerFileListGet,   ({ message, completion, fileKeep, signal }) -> { attachList, failList } | null:
//                          THE FILES AN ANSWER BROUGHT (what a provider's servers made for it: a chart,
//                          a document), kept by the host before the answer is told whole, where the
//                          log keeps files (fileKeep: logStore.fileKeep). attachList as a person's
//                          message has it ([{ id, kind: image | text | file, name, mime, size, url }]),
//                          kept in meta.attachList of the answer and drawn under it; failList
//                          ([{ name, message }]) said in fileMessage. absent: an answer brings none
//     stepMax, idMake, timeGet
//   })
//
//   entryList     [{ id, time, message, meta }]: the log. message is an OpenAI message; meta is what
//                 the page knows beside it: { text, attachList, refList } of what the person sent,
//                 { usage, model, keySource?, keyLabel?, x_provider?, attachList? } of an answer (the model
//                 asked; x_provider: what its provider said beside it, in its own words, as the completion
//                 said it; attachList: the files it brought, kept as files; where the key
//                 that asked came from, when the service says), { isPartial } of an answer that was
//                 stopped, { isError } of a tool that failed
//   status        idle | loading | running | error, with statusMessage
//   streaming     while a turn runs: { step, text, reasoningText, toolCallList, toolRunList }, null
//                 otherwise. reasoningText: what the model says of its reasoning while it reasons.
//                 toolRunList: [{ id, name, args, state: confirming | running | done | error | declined }]
//   confirmPending   a tool waits for the person to say whether it may run: { id, call: { id, name,
//                 args }, confirm: { title, text, kind?, isDanger?, allowLabel?, declineLabel? } }, null
//                 otherwise. confirmAnswer(isAllowed, message?) answers it; stopping the turn declines it
//   send(input)   a message of the person, and the turn it starts. input: a text, or what the chat
//                 box hands: { text, partList?, attachList?, refList? }
//                   text        what was typed, as words
//                   partList    the same in the order it was typed, with what stands in the line:
//                               OpenAI content parts ({ type: 'text' } | { type: 'image_url' })
//                   attachList  what was put WITH the message: [{ id, kind: image | text | file, name,
//                               mime, size, url?, text?, blob?, note? }]. note: what the host says
//                               of a picture it made (a screenshot: of what, which part), read by
//                               the model in front of the picture
//                   assetList   optional: EVERY asset of the message, with it or in its text, in the
//                               order they were put in: [{ id, kind, name, mime, size, url?, blob?,
//                               note?, width?, height?, place: line | over }]. kept beside the
//                               message (meta.attachList), never read by the model: what is read
//                               of them stands in partList (in the text) and attachList (with it)
//                   textPartList  optional: what was typed as it is drawn again, a label where a
//                               token stood (chat-box-part.js): kept as meta.textPartList
//                   refList     the things referred to: [{ kind, id, label }]
//                 A PICTURE OR A FILE IS KEPT AS A FILE where the store of the log keeps files
//                 (logStore.fileKeep): the message names it by what the store answered, and never
//                 carries its bytes; what the store did not take stays as it came, and fileMessage
//                 says so
//   fileUrl(url)  where a picture or a file a message names is shown from (FileUrlStore of
//                 agent-file.js): the url itself, '' while it is asked for, null when it is gone
//   stop()        the running turn stops where it is; what the model had said is kept
//   load()        the log read from its store; clear(): the log emptied, there too
//
// A CONVERSATION TAKEN UP AGAIN (agent-resume.js). A log read back from its store (the page was
// opened anew, the conversation chosen from a list) goes on with a note in front of the next
// message of the person: that the conversation paused, for how long, and that what was seen before
// is to be looked at again. The same after a long pause on the same page. The entry keeps what it
// was told (meta.resume: { kind, gapMs }), so a list draws the pause. A call of a tool the log ends
// with and nothing answered (the page went while it ran) is answered then, as not run: a log is
// only sent whole when every call of it has its answer.
//
// THE LOG IS ONLY ADDED TO. Every request carries the whole log as it was sent
// and answered: an entry is never changed, reordered or dropped while the
// conversation goes on, the system text stays what it was at the first turn,
// and the tools stay the same. An endpoint keeps what it read of a
// conversation (and what its model reasoned) only for one that stayed as it
// was; a log that was edited is read again from its start, and loses that.
// What is new each turn goes into the message of the person (contextTextGet),
// or is asked for by the model through a tool.

export const STATUS_IDLE = 'idle';
export const STATUS_LOADING = 'loading';
export const STATUS_RUNNING = 'running';
export const STATUS_ERROR = 'error';

let idCount = 0;
function idDefaultMake() {
	idCount += 1;
	return `${Date.now().toString(36)}${idCount.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function logStoreMemoryCreate(entryListInitial = []) {
	let entryList = [...entryListInitial];
	return {
		load: async () => ({ code: 0, message: '', data: { entryList: [...entryList] } }),
		append: async (more) => {
			entryList = [...entryList, ...more];
			return { code: 0, message: '' };
		},
		clear: async () => {
			entryList = [];
			return { code: 0, message: '' };
		},
	};
}

// what the person sent, as the message the model reads and as what the page keeps of it. the things
// referred to and what was put over the box come first, then what was typed, in its order. a
// picture or a file kept as a file (messageFileKeep) is named by its url: in its part, and in
// meta.attachList for what stood over the box
export async function userMessageBuild(input, referenceResolve, contextText = '', resumeText = '') {
	const given = typeof input === 'string' ? { text: input } : input ?? {};
	const text = String(given.text ?? '');
	const partList = [];
	const refList = [];
	// a conversation taken up again says so first: what follows is read in that light
	if (resumeText) partList.push({ type: 'text', text: String(resumeText) });
	// what is true now, in front of everything: read by the model as part of this message
	if (contextText) partList.push({ type: 'text', text: String(contextText) });
	for (const reference of given.refList ?? []) {
		let resolved = null;
		try {
			resolved = referenceResolve ? await referenceResolve(reference) : null;
		} catch (error) {
			resolved = { code: -1, message: String(error?.message ?? error) };
		}
		const isResolved = Boolean(resolved && resolved.code === 0 && typeof resolved.data?.text === 'string' && resolved.data.text !== '');
		if (isResolved) partList.push({ type: 'text', text: `[${reference.label || reference.id}]\n${resolved.data.text}` });
		refList.push({ kind: reference.kind ?? '', id: reference.id ?? '', label: reference.label ?? '', isResolved });
	}
	const attachList = [];
	// what is kept of an asset beside the message (never read by the model): it is drawn from this
	const attachMetaBuild = (attach) => ({
		id: attach.id ?? '', kind: attach.kind ?? 'file', name: attach.name ?? '', mime: attach.mime ?? '', size: Number(attach.size) || 0,
		// a file kept as a file is named by its url (a picture as its bytes is in its part alone)
		...(typeof attach.url === 'string' && attach.url && !attach.url.startsWith('data:') ? { url: attach.url } : {}),
		...(typeof attach.note === 'string' && attach.note.trim() !== '' ? { note: attach.note.trim() } : {}),
		// the size of a picture: what draws it holds its place before it is read
		...(Number(attach.width) > 0 && Number(attach.height) > 0 ? { width: Number(attach.width), height: Number(attach.height) } : {}),
		...(attach.place === 'line' || attach.place === 'over' ? { place: attach.place } : {}),
	});
	// every asset of the message (the chat box hands them: with the message, and in its text), in the
	// order they were put in: kept as they are listed, so a picture of the text is drawn beside the
	// others. absent (a host handing what is put with the message alone): those are listed
	const assetGivenList = Array.isArray(given.assetList) ? given.assetList : null;
	for (const attach of given.attachList ?? []) {
		// a picture the host made says what it shows, in front of it (note: a screenshot of what, which part)
		if (attach.kind === 'image' && attach.url) {
			if (typeof attach.note === 'string' && attach.note.trim() !== '') partList.push({ type: 'text', text: `[${attach.name || 'picture'}: the next picture] ${attach.note.trim()}` });
			partList.push({ type: 'image_url', image_url: { url: attach.url } });
		}
		else if (typeof attach.text === 'string' && attach.text !== '') partList.push({ type: 'text', text: `[${attach.name || 'file'}]\n${attach.text}` });
		// a file that is neither a picture nor words is named, so the model knows it was put there and cannot be read
		else partList.push({ type: 'text', text: `[${attach.name || 'file'}] a file${attach.mime ? ` of the type ${attach.mime}` : ''}, ${Number(attach.size) || 0} bytes: its content is not given here` });
		if (!assetGivenList) attachList.push(attachMetaBuild(attach));
	}
	if (assetGivenList) attachList.push(...assetGivenList.map(attachMetaBuild));
	// what was typed as it is drawn again: words, and a label where a token stood
	const textPartList = textPartListRead(given.textPartList);
	// a message written by somebody else than the person at the page (who joined the conversation
	// from elsewhere) says who wrote it, in front of what they wrote
	const author = given.author && typeof given.author === 'object' ? { kind: String(given.author.kind ?? ''), name: String(given.author.name ?? '') } : null;
	if (author) partList.push({ type: 'text', text: `${author.name || 'Somebody else'} wrote:` });
	// a part of the line as the model reads it: what the box keeps beside a picture (its name) left out
	if (Array.isArray(given.partList) && given.partList.length) partList.push(...given.partList.map((part) => (part?.type === 'image_url' ? { type: 'image_url', image_url: part.image_url } : part)));
	else if (text !== '') partList.push({ type: 'text', text });
	const isTextOnly = partList.length === 1 && partList[0].type === 'text';
	const isTextAll = partList.every((part) => part.type === 'text');
	return {
		// words alone are one text, so every endpoint reads them
		message: { role: ROLE_USER, content: isTextOnly ? partList[0].text : isTextAll && author ? partList.map((part) => part.text).join('\n') : partList },
		meta: {
			text, ...(attachList.length ? { attachList } : {}), ...(refList.length ? { refList } : {}), ...(author ? { author } : {}),
			...(textPartList.length ? { textPartList } : {}),
			// what the host keeps beside it (where the message came from): its own keys, never read here
			...(given.meta && typeof given.meta === 'object' ? given.meta : {}),
		},
	};
}

// what was typed, as it is drawn again (the chat box hands it): [{ type: 'text', text } | { type: 'asset',
// id, name } | { type: 'ref', kind, id, label }]; anything else left out
function textPartListRead(listInput) {
	const list = [];
	for (const part of Array.isArray(listInput) ? listInput : []) {
		if (part?.type === 'text' && typeof part.text === 'string' && part.text !== '') list.push({ type: 'text', text: part.text });
		else if (part?.type === 'asset' && part.id) list.push({ type: 'asset', id: String(part.id), name: String(part.name ?? '') });
		else if (part?.type === 'ref') list.push({ type: 'ref', kind: String(part.kind ?? ''), id: String(part.id ?? ''), label: String(part.label ?? '') });
	}
	return list;
}

export class AgentSession {
	entryList = [];
	status = STATUS_IDLE;
	statusMessage = '';
	// what the store of the log last refused, '' when it took everything
	logMessage = '';
	// what of the pictures and files of the last message was not kept as a file, '' when all was
	fileMessage = '';
	streaming = null;
	usage = null;
	isLoaded = false;
	// the system text of the conversation, once it was read (null: not yet)
	systemText = null;
	// a tool waits for the person to say whether it may run (null: none does)
	confirmPending = null;

	constructor(option = {}) {
		this.option = option;
		// the log was read back from its store and nothing was said since: the next message takes it up again
		this.isLogReadBack = false;
		this.logStore = option.logStore ?? logStoreMemoryCreate();
		this.abort = null;
		this.confirmDone = null;
		this.writeChain = Promise.resolve();
		// where the pictures and files the log names are shown from: asked of the store of the log
		this.fileUrlStore = new FileUrlStore(typeof this.logStore.fileUrlGet === 'function' ? (urlList) => this.logStore.fileUrlGet(urlList) : null);
		// fileUrl is read while a list is drawn, and the list is drawn again when the address arrives: no action
		makeAutoObservable(this, { option: false, logStore: false, abort: false, confirmDone: false, writeChain: false, fileUrlStore: false, isLogReadBack: false, fileUrl: false }, { autoBind: true });
	}

	// the address a picture or a file a message names is shown from: the url itself (a data address),
	// '' while it is asked for, null when it is gone
	fileUrl(url) {
		return this.fileUrlStore.get(url);
	}

	get isBusy() {
		return this.status === STATUS_RUNNING || this.status === STATUS_LOADING;
	}

	// a conversation that is only read here: nothing is sent, nothing is written
	get isReadOnly() {
		return this.option.isReadOnly === true;
	}

	// the messages of the log, as a request carries them
	get messageList() {
		return this.entryList.map((entry) => entry.message);
	}

	// a value of the options that may be given fixed (key) or read when a turn starts (keyGet)
	optionValueGet(key) {
		const get = this.option[`${key}Get`];
		return typeof get === 'function' ? get() : this.option[key];
	}

	entryMake(message, meta = {}) {
		return { id: (this.option.idMake ?? idDefaultMake)(), time: (this.option.timeGet ?? Date.now)(), message, meta };
	}

	async load() {
		if (this.status === STATUS_RUNNING) return { code: -2, message: w('a turn is running') };
		this.status = STATUS_LOADING;
		this.statusMessage = '';
		let result;
		try {
			result = await this.logStore.load();
		} catch (error) {
			result = { code: -1, message: String(error?.message ?? error) };
		}
		runInAction(() => {
			if (result?.code === 0) {
				this.entryList = [...(result.data?.entryList ?? [])];
				this.usage = this.entryList.reduce((sum, entry) => (entry.meta?.usage ? usageAdd(sum, entry.meta.usage) : sum), null);
				this.isLoaded = true;
				this.isLogReadBack = this.entryList.length > 0;
				this.status = STATUS_IDLE;
			} else {
				this.status = STATUS_ERROR;
				this.statusMessage = result?.message || w('the conversation was not read');
			}
		});
		return result ?? { code: -1, message: w('the conversation was not read') };
	}

	// entries added to the log, and written to its store one write after another, in their order.
	// a write that fails is said (logMessage) and the conversation goes on
	entryAdd(entryList) {
		this.entryList.push(...entryList);
		this.writeChain = this.writeChain.then(async () => {
			let result;
			try {
				result = await this.logStore.append(entryList);
			} catch (error) {
				result = { code: -1, message: String(error?.message ?? error) };
			}
			runInAction(() => {
				this.logMessage = result?.code === 0 ? '' : result?.message || w('the conversation was not kept');
			});
		});
		return this.writeChain;
	}

	// the person asked whether a tool may run: kept as confirmPending until confirmAnswer, or until
	// the turn is stopped (which declines it)
	confirmAsk({ call, confirm, signal }) {
		if (typeof this.option.confirmAsk === 'function') return this.option.confirmAsk({ call, confirm, signal });
		return new Promise((resolve) => {
			const done = (answer) => {
				if (this.confirmDone !== done) return;
				this.confirmDone = null;
				signal?.removeEventListener?.('abort', stopped);
				runInAction(() => { this.confirmPending = null; });
				resolve(answer);
			};
			const stopped = () => done({ isAllowed: false, message: 'the turn was stopped' });
			this.confirmDone = done;
			signal?.addEventListener?.('abort', stopped, { once: true });
			runInAction(() => { this.confirmPending = { id: call.id, call, confirm }; });
		});
	}

	// what the person said of the tool that waits: it may run, or it may not
	confirmAnswer(isAllowed, message = '') {
		this.confirmDone?.({ isAllowed: isAllowed === true, message: String(message ?? '') });
	}

	async send(input) {
		if (this.isReadOnly) return { code: -8, message: w('this conversation is only read here') };
		if (this.isBusy) return { code: -2, message: w('a turn is running: stop it, or wait for it') };
		runInAction(() => {
			this.status = STATUS_RUNNING;
			this.statusMessage = '';
			this.streaming = { step: 0, text: '', reasoningText: '', toolCallList: [], toolRunList: [] };
			// read once, and the same from then on
			if (this.systemText === null) this.systemText = String(this.optionValueGet('systemText') ?? '');
		});
		const abort = new AbortController();
		this.abort = abort;
		// its pictures and files kept as files where the store of the log keeps files: named, never carried
		const fileKeep = typeof this.logStore.fileKeep === 'function' ? (file) => this.logStore.fileKeep(file) : null;
		const kept = await messageFileKeep(input, fileKeep);
		runInAction(() => {
			this.fileMessage = kept.failList.length
				? w(kept.failList.length === 1 ? '{name} was not kept as a file ({message}): sent inside the message' : '{name} were not kept as a file ({message}): sent inside the message', { name: kept.failList.map((one) => one.name).join(w(', ')), message: kept.failList[0].message })
				: '';
		});
		// the calls the log ends with and nothing answered (the page went while they ran): answered now, as not run
		const callOpenList = logCallOpenListGet(this.entryList);
		if (callOpenList.length) {
			runInAction(() => void this.entryAdd(callOpenList.map((call) => this.entryMake(
				{ role: ROLE_TOOL, tool_call_id: call.id, content: JSON.stringify({ error: 'not run: the page was closed before this call was answered' }) },
				{ isError: true, isLost: true },
			))));
		}
		// a conversation taken up again (its log read back, or a long pause): said in front of the message
		const timeNow = (this.option.timeGet ?? Date.now)();
		const resume = resumeStateGet({ timeLast: this.entryList.at(-1)?.time, timeNow, isReloaded: this.isLogReadBack, gapMs: this.option.resumeGapMs });
		this.isLogReadBack = false;
		const resumeText = !resume ? '' : typeof this.option.resumeTextGet === 'function' ? String(this.option.resumeTextGet(resume) ?? '') : resumeTextBuild(resume, this.optionValueGet('resumeHint') ?? '');
		const user = await userMessageBuild(kept.input, this.option.referenceResolve, this.optionValueGet('contextText') ?? '', resumeText);
		if (resume) user.meta.resume = { kind: resume.kind, gapMs: resume.gapMs };
		const messageListBefore = this.messageList;
		runInAction(() => void this.entryAdd([this.entryMake(user.message, user.meta)]));
		const systemText = this.systemText;
		let addedCount = 0;
		const result = await agentTurnRun({
			complete: this.option.complete,
			messageList: [...(systemText ? [{ role: ROLE_SYSTEM, content: String(systemText) }] : []), ...messageListBefore, user.message],
			toolList: this.optionValueGet('toolList') ?? [],
			request: this.optionValueGet('request') ?? {},
			stepMax: this.option.stepMax,
			signal: abort.signal,
			confirmAsk: this.confirmAsk,
			// a picture a tool answered kept as a file where the log keeps files: named in its message, never carried
			toolContentMap: fileKeep ? (content) => contentFileKeep(content, fileKeep) : undefined,
			// the files an answer brought, kept by the host where the log keeps files, before the answer is told whole
			answerMetaGet: typeof this.option.answerFileListGet === 'function' ? (got) => this.answerFileListKeep(got, fileKeep) : undefined,
			onEvent: (event) => runInAction(() => {
				if (!this.streaming) return;
				if (event.type === 'step') this.streaming = { ...this.streaming, step: event.step, text: '', reasoningText: '', toolCallList: [], isAnswerFileKeeping: false };
				else if (event.type === 'answerMeta') this.streaming = { ...this.streaming, isAnswerFileKeeping: true };
				else if (event.type === 'delta') this.streaming = { ...this.streaming, text: event.text, reasoningText: event.reasoningText ?? '', toolCallList: event.toolCallList.map((call) => ({ ...call })) };
				else if (event.type === 'message') {
					addedCount += 1;
					this.usage = event.usage ? usageAdd(this.usage, event.usage) : this.usage;
					this.streaming = { ...this.streaming, text: '', reasoningText: '', toolCallList: [], isAnswerFileKeeping: false };
					void this.entryAdd([this.entryMake(event.message, {
						...(event.usage ? { usage: event.usage } : {}), ...(event.model ? { model: event.model } : {}),
						// where its key came from, said by the service (never the key): what the answer is annotated with
						...(event.key?.source ? { keySource: String(event.key.source) } : {}), ...(event.key?.label ? { keyLabel: String(event.key.label) } : {}),
						// what the provider said beside the answer, in its own words; the files it brought, kept as files
						...(event.provider ? { x_provider: event.provider } : {}),
						...(Array.isArray(event.meta?.attachList) && event.meta.attachList.length ? { attachList: event.meta.attachList } : {}),
					})]);
				} else if (event.type === 'toolConfirm' || event.type === 'toolStart') {
					// a tool the person is asked about waits (confirming), then runs
					const state = event.type === 'toolConfirm' ? 'confirming' : 'running';
					const isListed = this.streaming.toolRunList.some((run) => run.id === event.call.id);
					this.streaming = {
						...this.streaming,
						toolRunList: isListed
							? this.streaming.toolRunList.map((run) => (run.id === event.call.id ? { ...run, state } : run))
							: [...this.streaming.toolRunList, { ...event.call, state }],
					};
				} else if (event.type === 'toolEnd') {
					addedCount += 1;
					const state = event.isDeclined ? 'declined' : event.isError ? 'error' : 'done';
					this.streaming = { ...this.streaming, toolRunList: this.streaming.toolRunList.map((run) => (run.id === event.call.id ? { ...run, state } : run)) };
					void this.entryAdd([this.entryMake(event.message, { ...(event.isError ? { isError: true } : {}), ...(event.isDeclined ? { isDeclined: true } : {}) })]);
				}
				this.option.onEvent?.(event);
			}),
		});
		runInAction(() => {
			// what the turn made and no event said: what the model had said when it was stopped
			const restList = (result.data?.messageList ?? []).slice(addedCount);
			if (restList.length) void this.entryAdd(restList.map((message) => this.entryMake(message, message.role === ROLE_ASSISTANT ? { isPartial: true } : {})));
			this.streaming = null;
			this.abort = null;
			this.confirmPending = null;
			const isStopped = result.code === CODE_STOPPED;
			this.status = result.code === 0 || isStopped ? STATUS_IDLE : STATUS_ERROR;
			this.statusMessage = result.code === 0 ? (result.data?.finishReason === 'stepMax' ? result.message : '') : isStopped ? '' : result.message;
		});
		await this.writeChain;
		return result;
	}

	// the files an answer brought, as the host keeps them (answerFileListGet) -> the meta of the answer
	// ({ attachList }), or null. what was not kept is said in fileMessage
	async answerFileListKeep({ message, completion, signal }, fileKeep) {
		let got = null;
		try {
			got = await this.option.answerFileListGet({ message, completion, fileKeep, signal });
		} catch (error) {
			got = { attachList: [], failList: [{ name: w('the files of the answer'), message: String(error?.message ?? error) }] };
		}
		const attachList = (Array.isArray(got?.attachList) ? got.attachList : []).filter((one) => one && typeof one === 'object' && typeof one.url === 'string' && one.url);
		const failList = Array.isArray(got?.failList) ? got.failList : [];
		if (failList.length) {
			runInAction(() => {
				this.fileMessage = w(failList.length === 1 ? '{name} of the answer was not kept: {message}' : '{name} of the answer were not kept: {message}', { name: failList.map((one) => one.name).join(w(', ')), message: failList[0].message });
			});
		}
		return attachList.length ? { attachList: attachList.map((one) => ({ id: String(one.id ?? ''), kind: ['image', 'text'].includes(one.kind) ? one.kind : 'file', name: String(one.name ?? ''), mime: String(one.mime ?? ''), size: Number(one.size) || 0, url: one.url })) } : null;
	}

	stop() {
		this.abort?.abort();
	}

	async clear() {
		if (this.isReadOnly) return { code: -8, message: w('this conversation is only read here') };
		if (this.isBusy) return { code: -2, message: w('a turn is running') };
		let result = { code: 0, message: '' };
		try {
			if (this.logStore.clear) result = await this.logStore.clear();
		} catch (error) {
			result = { code: -1, message: String(error?.message ?? error) };
		}
		runInAction(() => {
			if (result.code === 0) {
				this.entryList = [];
				this.usage = null;
				this.status = STATUS_IDLE;
				this.statusMessage = '';
				// another conversation begins: its system text is read anew
				this.systemText = null;
			} else this.statusMessage = result.message;
		});
		return result;
	}
}

// the entries a list draws: what the person said and what the model answered, with the tools a
// message called and what each answered beside it (its words, its pictures)
export function entryShownListBuild(entryList) {
	const resultByCallId = new Map();
	for (const entry of entryList) {
		if (entry.message?.role === ROLE_TOOL) resultByCallId.set(entry.message.tool_call_id, entry);
	}
	return entryList
		.filter((entry) => entry.message?.role === ROLE_USER || entry.message?.role === ROLE_ASSISTANT)
		.map((entry) => ({
			entry,
			role: entry.message.role,
			toolList: (entry.message.tool_calls ?? []).map((call) => ({
				id: call.id, name: call.function?.name ?? '', argumentsText: call.function?.arguments ?? '',
				resultText: contentTextGet(resultByCallId.get(call.id)?.message?.content),
				resultImageList: contentImageListGet(resultByCallId.get(call.id)?.message?.content),
				isDone: resultByCallId.has(call.id), isError: Boolean(resultByCallId.get(call.id)?.meta?.isError),
				isDeclined: Boolean(resultByCallId.get(call.id)?.meta?.isDeclined),
			})),
		}));
}
