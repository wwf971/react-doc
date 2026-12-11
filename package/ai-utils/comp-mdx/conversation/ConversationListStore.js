import { makeAutoObservable, observable, reaction, runInAction } from 'mobx';
import { ROLE_USER } from '../agent/agent-message.js';
import { aiWord as w } from '../word/ai-word.js';
import { conversationListSort, conversationTitleMake } from './conversation-keeper.js';

// The conversations of an assistant, as a panel lists them and has one open
// (../../doc/README.md#conversations-kept): what a keeper keeps (conversation-keeper.js), read
// into a list, and the session of the conversation that is open. A conversation is there again
// after the page was closed; another is opened from the list and goes on from where it was; one is
// removed when the person says so.
//
//   new ConversationListStore({ keeperGet, sessionMake, storageKey?, storage? })
//     keeperGet     () -> the keeper, or null while there is none yet (a service being reached).
//                   read in a reaction: a function reading observables is followed, and another
//                   keeper (the account signed in changed) begins again
//     sessionMake   (option) -> an AgentSession, or null while no model can be asked. the host makes
//                   it as it makes any session of its harness (its tools, its system text), with
//                   what it is handed here spread in: { logStore, isReadOnly, … }
//     storageKey    what the conversation open is remembered under in the browser
//     storage       { getItem, setItem }: the local storage of the browser when absent
//
//   list        the conversations, the latest touched first: [{ id, title, timeCreated, timeUpdated, messageCount }]
//   currentId   the conversation open; '' for a new one, which is kept from its first message on
//   current     its head, null for a new one
//   session     the session of the conversation open (null: none can be made yet)
//   status      idle | loading | ready | error, with message
//   isReadOnly  the keeper only reads: nothing new, nothing renamed, nothing removed
//
//   open(id)    a kept conversation opened: its log read, and gone on with from there
//   startNew()  a new conversation
//   remove(id), rename(id, title), refresh()
//
// A NEW CONVERSATION IS KEPT FROM ITS FIRST MESSAGE ON. Until something is said there is nothing to
// keep, and a list of conversations nobody said anything in helps nobody: the conversation is made
// at its keeper when its first entry is written, and named after the first words said in it.
//
// THE CONVERSATION OPEN IS REMEMBERED, per keeper: the page opened again shows the conversation it
// showed, read back from its keeper, and the next message takes it up again (agent-resume.js).

export const CONVERSATION_STATUS_IDLE = 'idle';
export const CONVERSATION_STATUS_LOADING = 'loading';
export const CONVERSATION_STATUS_READY = 'ready';
export const CONVERSATION_STATUS_ERROR = 'error';

const CODE_NOT_FOUND = -3;

function storageDefaultGet() {
	try {
		return typeof globalThis.localStorage?.getItem === 'function' ? globalThis.localStorage : null;
	} catch {
		return null;
	}
}

export class ConversationListStore {
	status = CONVERSATION_STATUS_IDLE;
	message = '';
	list = [];
	currentId = '';
	session = null;
	keeper = null;
	// what is being asked of the keeper for one conversation: { id, kind: open | remove | rename }
	busy = null;

	constructor({ keeperGet, sessionMake, storageKey = 'ai-utils.conversation', storage } = {}) {
		this.keeperGet = keeperGet;
		this.sessionMake = sessionMake;
		this.storageKey = storageKey;
		this.storage = storage === undefined ? storageDefaultGet() : storage;
		// which taking of a keeper is the latest: an answer of an earlier one is dropped
		this.takeCount = 0;
		makeAutoObservable(this, {
			keeperGet: false, sessionMake: false, storageKey: false, storage: false, takeCount: false,
			session: observable.ref, keeper: observable.ref, list: observable.ref,
		}, { autoBind: true });
		this.dispose = reaction(() => (typeof this.keeperGet === 'function' ? this.keeperGet() : null) ?? null, (keeper) => void this.keeperTake(keeper), { fireImmediately: true });
	}

	get isReadOnly() {
		return this.keeper?.isReadOnly === true;
	}

	get current() {
		return this.list.find((one) => one.id === this.currentId) ?? null;
	}

	// ------------------------------------------------- what is remembered in the browser

	openRememberedGet(keeper) {
		try {
			const kept = JSON.parse(this.storage?.getItem(`${this.storageKey}.open`) || '{}');
			return typeof kept?.[keeper.id] === 'string' ? kept[keeper.id] : '';
		} catch {
			return '';
		}
	}

	openRemember(conversationId) {
		if (!this.keeper) return;
		try {
			const kept = JSON.parse(this.storage?.getItem(`${this.storageKey}.open`) || '{}');
			const next = { ...(kept && typeof kept === 'object' ? kept : {}), [this.keeper.id]: conversationId };
			this.storage?.setItem(`${this.storageKey}.open`, JSON.stringify(next));
		} catch {
			// a storage that is full or closed: remembered for this page only
		}
	}

	// ------------------------------------------------------------------ the keeper

	// another keeper (or the first): its list read, and the conversation the person had open shown again
	async keeperTake(keeper) {
		this.takeCount += 1;
		const take = this.takeCount;
		this.session?.stop();
		runInAction(() => {
			this.keeper = keeper;
			this.session = null;
			this.list = [];
			this.currentId = '';
			this.busy = null;
			this.status = keeper ? CONVERSATION_STATUS_LOADING : CONVERSATION_STATUS_IDLE;
			this.message = '';
		});
		if (!keeper) return;
		const listed = await this.listRead(keeper);
		if (take !== this.takeCount) return;
		runInAction(() => {
			this.list = listed.code === 0 ? listed.list : [];
			this.status = listed.code === 0 ? CONVERSATION_STATUS_READY : CONVERSATION_STATUS_ERROR;
			this.message = listed.code === 0 ? '' : listed.message;
		});
		const remembered = this.openRememberedGet(keeper);
		const isKept = (id) => this.list.some((one) => one.id === id);
		// who only reads is shown the latest; who writes, what they had open, else a new one
		const first = isKept(remembered) ? remembered : keeper.isReadOnly === true ? this.list[0]?.id ?? '' : '';
		if (first) await this.open(first);
		else this.startNew();
	}

	async listRead(keeper) {
		let result;
		try {
			result = await keeper.list();
		} catch (error) {
			result = { code: -1, message: String(error?.message ?? error) };
		}
		if (result?.code !== 0) return { code: result?.code ?? -1, message: result?.message || w('The conversations were not read'), list: [] };
		return { code: 0, message: '', list: conversationListSort(result.data?.conversationList ?? []) };
	}

	async refresh() {
		const keeper = this.keeper;
		if (!keeper) return { code: -1, message: w('Nothing keeps conversations here') };
		const listed = await this.listRead(keeper);
		if (keeper !== this.keeper) return listed;
		runInAction(() => {
			if (listed.code === 0) {
				this.list = listed.list;
				this.status = CONVERSATION_STATUS_READY;
				this.message = '';
			} else this.message = listed.message;
		});
		return listed;
	}

	headPut(head) {
		this.list = conversationListSort([head, ...this.list.filter((one) => one.id !== head.id)]);
	}

	// ----------------------------------------------------------------- a session

	// the session of a conversation: its log at the keeper; for a new one ('') the conversation is
	// made there by the first thing written
	sessionFor(conversationId) {
		const keeper = this.keeper;
		if (!keeper || typeof this.sessionMake !== 'function') return null;
		const state = { id: conversationId, making: null };
		const ensure = (title) => {
			if (state.id) return Promise.resolve({ code: 0, message: '' });
			if (!state.making) {
				state.making = Promise.resolve(keeper.create({ title })).then((made) => {
					state.making = null;
					if (made?.code !== 0) return { code: made?.code ?? -1, message: made?.message || w('The conversation was not kept') };
					state.id = made.data.id;
					runInAction(() => {
						if (this.keeper !== keeper) return;
						this.headPut(made.data);
						// still the conversation shown: it has its id now
						if (this.session === holder.session) {
							this.currentId = state.id;
							this.openRemember(state.id);
						}
					});
					return { code: 0, message: '' };
				}, (error) => {
					state.making = null;
					return { code: -1, message: String(error?.message ?? error) };
				});
			}
			return state.making;
		};
		const titleOf = (entryList) => conversationTitleMake(entryList.find((entry) => entry?.message?.role === ROLE_USER)?.meta?.text ?? '');
		const logStore = {
			load: async () => (state.id ? keeper.logStoreGet(state.id).load() : { code: 0, message: '', data: { entryList: [] } }),
			append: async (entryList) => {
				const title = titleOf(entryList);
				const isNew = !state.id;
				const ensured = await ensure(title);
				if (ensured.code !== 0) return ensured;
				const result = await keeper.logStoreGet(state.id).append(entryList);
				if (result?.code === 0) {
					const head = this.list.find((one) => one.id === state.id);
					// one made before its first words (by a file kept) is named by them now
					if (!isNew && head && !head.title && title) void this.rename(state.id, title);
					runInAction(() => {
						const now = this.list.find((one) => one.id === state.id);
						if (now && this.keeper === keeper) this.headPut({ ...now, messageCount: (Number(now.messageCount) || 0) + entryList.length, timeUpdated: Date.now() });
					});
				}
				return result;
			},
			// the files of its messages, where the keeper keeps files: a new conversation is made by the first of them
			...(keeper.isFileKept === true ? {
				fileKeep: async (file) => {
					const ensured = await ensure('');
					if (ensured.code !== 0) return ensured;
					return keeper.logStoreGet(state.id).fileKeep(file);
				},
				fileUrlGet: async (urlList) => (state.id ? keeper.logStoreGet(state.id).fileUrlGet(urlList) : { code: 0, message: '', data: { byUrl: {} } }),
			} : {}),
		};
		const holder = { session: null };
		holder.session = this.sessionMake({
			logStore,
			isReadOnly: keeper.isReadOnly === true,
			...(typeof keeper.sessionOptionGet === 'function' ? keeper.sessionOptionGet({ conversationIdGet: () => state.id }) : {}),
		}) ?? null;
		return holder.session;
	}

	// the session made again where none could be made before (no model could be asked yet)
	sessionEnsure() {
		if (this.session || !this.keeper || this.status !== CONVERSATION_STATUS_READY) return;
		if (this.currentId) void this.open(this.currentId, { isForced: true });
		else this.startNew();
	}

	// a kept conversation opened: its log read back; what is said next takes it up again
	async open(conversationId, { isForced = false } = {}) {
		if (!this.keeper) return { code: -1, message: w('Nothing keeps conversations here') };
		if (!isForced && conversationId === this.currentId && this.session) return { code: 0, message: '' };
		this.session?.stop();
		const session = this.sessionFor(conversationId);
		runInAction(() => {
			this.session = session;
			this.currentId = conversationId;
			this.busy = { id: conversationId, kind: 'open' };
			this.message = '';
		});
		this.openRemember(conversationId);
		const result = session ? await session.load() : { code: 0, message: '' };
		runInAction(() => {
			if (this.busy?.id === conversationId && this.busy.kind === 'open') this.busy = null;
		});
		// one that is gone (removed elsewhere) leaves the list, and a new one is shown in its place
		if (result?.code === CODE_NOT_FOUND && this.currentId === conversationId) {
			runInAction(() => {
				this.list = this.list.filter((one) => one.id !== conversationId);
				this.message = w('That conversation is kept no more');
			});
			this.startNew();
		}
		return result ?? { code: 0, message: '' };
	}

	// a new conversation: nothing is kept of it until something is said
	startNew() {
		if (!this.keeper) return;
		this.session?.stop();
		// who only reads begins nothing: the list alone is shown
		const session = this.isReadOnly ? null : this.sessionFor('');
		runInAction(() => {
			this.session = session;
			this.currentId = '';
			this.busy = null;
		});
		this.openRemember('');
	}

	// ------------------------------------------------------------------- changes

	async change(conversationId, kind, run) {
		const keeper = this.keeper;
		if (!keeper) return { code: -1, message: w('Nothing keeps conversations here') };
		if (this.isReadOnly) return { code: -8, message: w('These conversations are only read here') };
		runInAction(() => { this.busy = { id: conversationId, kind }; });
		let result;
		try {
			result = await run(keeper);
		} catch (error) {
			result = { code: -1, message: String(error?.message ?? error) };
		}
		runInAction(() => {
			if (this.busy?.id === conversationId && this.busy.kind === kind) this.busy = null;
			this.message = result?.code === 0 ? '' : result?.message || w('The keeper of the conversations refused it');
		});
		return result ?? { code: -1, message: '' };
	}

	async remove(conversationId) {
		const result = await this.change(conversationId, 'remove', (keeper) => keeper.remove(conversationId));
		if (result.code !== 0 && result.code !== CODE_NOT_FOUND) return result;
		const isCurrent = this.currentId === conversationId;
		runInAction(() => { this.list = this.list.filter((one) => one.id !== conversationId); });
		if (isCurrent) this.startNew();
		return { code: 0, message: '' };
	}

	async rename(conversationId, title) {
		const result = await this.change(conversationId, 'rename', (keeper) => keeper.update(conversationId, { title: conversationTitleMake(title) }));
		if (result.code === 0 && result.data) {
			runInAction(() => {
				// its place in the list is by when it was last talked in, not by when it was named
				this.list = this.list.map((one) => (one.id === conversationId ? { ...one, title: result.data.title ?? '' } : one));
			});
		}
		return result;
	}
}
