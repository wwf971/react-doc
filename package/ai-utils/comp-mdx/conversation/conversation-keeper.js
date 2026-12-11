// The keeper of conversations (../../doc/README.md#conversations-kept): where the conversations
// of an assistant are kept for one person, so that a conversation is there again after the page
// was closed, is taken up again from a list, and is removed when the person says so. No React, no
// MobX.
//
// A session keeps ONE log (its logStore). A keeper keeps MANY conversations, each a head (what a
// list shows of it) and a log:
//
//   keeper = {
//     id                 where it keeps, as a short text ('browser:my-app', 'service:{instance}'):
//                        the conversation a person had open is remembered under it
//     isReadOnly?        what it lists is only read here (the conversations of somebody else, a
//                        reader who may not add): nothing is made, changed or removed through it
//     list()             -> { code, message, data: { conversationList } }   the latest touched first
//     create({ title?, model? })     -> { code, message, data: conversation }
//     update(id, { title })          -> { code, message, data: conversation }
//     remove(id)                     -> { code, message }
//     logStoreGet(id)                -> the store of its log, as a session takes it
//                                       ({ load, append, fileKeep?, fileUrlGet? }: AgentSession.js)
//     sessionOptionGet?({ conversationIdGet })
//                                    -> what a session of the keeper's own harness is made with
//                                       beside the log (a service: its completions name the
//                                       conversation, read when a model is asked)
//     fork?(id, { entryId, title? }) -> { code, message, data: conversation }: a branch, a new
//                                       conversation going on from an entry of another (below)
//   }
//   conversation = { id, title, timeCreated, timeUpdated, messageCount, model?, forkOf? }
//     times in unix milliseconds; title '' while it has none; forkOf { conversationId, entryId? }
//     for a branch
//
// WHO IS A KEEPER. A harness of a service that keeps conversations brings one (harness.conversations:
// kept for the account, on every device it signs in on). A page without such a service keeps them
// in the browser (conversation-keeper-browser.js): for whoever uses that browser, and only there.
//
// A CONVERSATION IS ONLY ADDED TO (AgentSession.js), so a keeper has no way to change or drop an
// entry: a log is appended to, and a conversation is removed whole.
//
// BRANCHES ARE RESERVED, NOT OFFERED. Going on differently from an earlier place (another answer,
// a message said otherwise) is a NEW conversation whose log is the first's up to there
// (agent-message.js: entryListBranchGet), with forkOf naming where it came from. A keeper that can
// make one says so by having fork; conversationKeeperCreate below has it. No panel offers it yet:
// what is here is the shape, so that offering it changes no keeper and no kept conversation.
//
//   conversationKeeperCreate({ id, table, timeGet?, idMake? }) -> keeper
//     a keeper over a table: the rows of the heads and of the entries, wherever they are
//     table = { headList(), headGet(id), headPut(head), headRemove(id),
//               entryList(conversationId) -> [entry] in their order,
//               entryAdd(conversationId, entryList, seqFirst), entryRemove(conversationId) }
//     every function a promise; one that fails throws, and the keeper answers { code: -1, message }
//   conversationTableMemoryCreate()   a table in memory: a test, a page that may keep nothing
//   conversationTitleMake(text)       the title of a conversation from the first words said in it
//   conversationListSort(list)        the latest touched first

export const CONVERSATION_TITLE_LENGTH_MAX = 80;

export function conversationTitleMake(text) {
	const line = String(text ?? '').split('\n').map((one) => one.trim()).find(Boolean) ?? '';
	const word = line.replace(/\s+/g, ' ');
	return word.length > CONVERSATION_TITLE_LENGTH_MAX ? `${word.slice(0, CONVERSATION_TITLE_LENGTH_MAX - 1).trimEnd()}…` : word;
}

export function conversationListSort(list) {
	return [...(list ?? [])].sort((a, b) => (Number(b.timeUpdated) || 0) - (Number(a.timeUpdated) || 0) || String(b.id).localeCompare(String(a.id)));
}

let idCount = 0;
function idDefaultMake() {
	idCount += 1;
	return `c${Date.now().toString(36)}${idCount.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function conversationTableMemoryCreate() {
	const headById = new Map();
	const entryListById = new Map();
	return {
		headList: async () => [...headById.values()].map((head) => ({ ...head })),
		headGet: async (id) => (headById.has(id) ? { ...headById.get(id) } : null),
		headPut: async (head) => { headById.set(head.id, { ...head }); },
		headRemove: async (id) => { headById.delete(id); },
		entryList: async (conversationId) => [...(entryListById.get(conversationId) ?? [])],
		entryAdd: async (conversationId, entryList) => { entryListById.set(conversationId, [...(entryListById.get(conversationId) ?? []), ...entryList]); },
		entryRemove: async (conversationId) => { entryListById.delete(conversationId); },
	};
}

export function conversationKeeperCreate({ id = 'memory', table = conversationTableMemoryCreate(), timeGet = Date.now, idMake = idDefaultMake } = {}) {
	const answer = async (run) => {
		try {
			return { code: 0, message: '', data: await run() };
		} catch (error) {
			return { code: error?.code ?? -1, message: String(error?.message ?? error), data: null };
		}
	};
	const missing = (conversationId) => Object.assign(new Error(`there is no conversation ${conversationId}`), { code: -3 });
	const headRead = async (conversationId) => {
		const head = await table.headGet(conversationId);
		if (!head) throw missing(conversationId);
		return head;
	};
	const headMake = ({ title = '', model = '', forkOf = null } = {}) => {
		const time = timeGet();
		return { id: idMake(), title: conversationTitleMake(title), timeCreated: time, timeUpdated: time, messageCount: 0, ...(model ? { model: String(model) } : {}), ...(forkOf ? { forkOf } : {}) };
	};
	// one write of a conversation after another: two appends never take the same places
	const chainById = new Map();
	const chained = (conversationId, run) => {
		const next = (chainById.get(conversationId) ?? Promise.resolve()).then(run, run);
		chainById.set(conversationId, next.catch(() => {}));
		return next;
	};
	const keeper = {
		id,
		list: () => answer(async () => ({ conversationList: conversationListSort(await table.headList()) })),
		create: (option = {}) => answer(async () => {
			const head = headMake(option);
			await table.headPut(head);
			return head;
		}),
		update: (conversationId, patch = {}) => answer(async () => {
			const head = await headRead(conversationId);
			const next = { ...head, ...(typeof patch.title === 'string' ? { title: conversationTitleMake(patch.title) } : {}) };
			await table.headPut(next);
			return next;
		}),
		remove: (conversationId) => answer(async () => {
			await table.entryRemove(conversationId);
			await table.headRemove(conversationId);
			return null;
		}),
		logStoreGet: (conversationId) => ({
			load: () => answer(async () => {
				await headRead(conversationId);
				return { entryList: await table.entryList(conversationId) };
			}),
			append: (entryList) => chained(conversationId, () => answer(async () => {
				const head = await headRead(conversationId);
				await table.entryAdd(conversationId, entryList, head.messageCount);
				await table.headPut({ ...head, messageCount: head.messageCount + entryList.length, timeUpdated: timeGet() });
				return null;
			})),
		}),
		// a branch: a new conversation whose log is the first's up to and including an entry (reserved)
		fork: (conversationId, { entryId = '', title } = {}) => answer(async () => {
			const from = await headRead(conversationId);
			const entryList = await table.entryList(conversationId);
			const index = entryId ? entryList.findIndex((entry) => entry?.id === entryId) : entryList.length - 1;
			if (entryId && index < 0) throw Object.assign(new Error(`the conversation holds no entry ${entryId}`), { code: -3 });
			const copyList = entryList.slice(0, index + 1);
			const head = { ...headMake({ title: title ?? from.title, model: from.model, forkOf: { conversationId, ...(entryId ? { entryId } : {}) } }), messageCount: copyList.length };
			await table.headPut(head);
			if (copyList.length) await table.entryAdd(head.id, copyList, 0);
			return head;
		}),
	};
	return keeper;
}
