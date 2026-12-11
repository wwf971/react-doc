import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AgentSession } from '../agent/AgentSession.js';
import { logCallOpenListGet, resumeStateGet, resumeTextBuild, durationTextGet, timeTextGet } from '../agent/agent-resume.js';
import { ConversationListStore } from './ConversationListStore.js';
import { conversationKeeperCreate, conversationTableMemoryCreate, conversationTitleMake } from './conversation-keeper.js';

// The conversations kept (../../doc/README.md#conversations-kept): a keeper over a table, the
// store of a panel on it (a conversation kept from its first message, there again when another
// store reads the same table, removed), and a conversation taken up again (what the model is told).

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// a model that answers by a script: each item a text, or the tool calls of an answer
function completeBuild(script, seen = []) {
	let index = 0;
	return async (request) => {
		seen.push(request);
		const item = script[Math.min(index, script.length - 1)];
		index += 1;
		const message = typeof item === 'string' ? { role: 'assistant', content: item } : { role: 'assistant', content: null, tool_calls: item };
		return { code: 0, message: '', data: { model: 'test', choices: [{ index: 0, message, finish_reason: typeof item === 'string' ? 'stop' : 'tool_calls' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } } };
	};
}

function storageMemory() {
	const map = new Map();
	return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => { map.set(key, String(value)); }, removeItem: (key) => { map.delete(key); } };
}

function storeBuild({ table, storage, script = ['an answer'], seen = [], clock, keeperMore = {} }) {
	const keeper = { ...conversationKeeperCreate({ id: 'test', table, timeGet: () => clock.now }), ...keeperMore };
	const store = new ConversationListStore({
		keeperGet: () => keeper,
		storage,
		sessionMake: (option) => new AgentSession({ complete: completeBuild(script, seen), timeGet: () => clock.now, systemText: 'system', ...option }),
	});
	return { keeper, store };
}

test('a keeper: conversations made, listed the latest first, renamed, removed', async () => {
	let now = 1000;
	const keeper = conversationKeeperCreate({ id: 'k', timeGet: () => now });
	const first = (await keeper.create({ title: '  first words\nsecond line ' })).data;
	assert.equal(first.title, 'first words');
	now = 2000;
	const second = (await keeper.create({ title: 'x'.repeat(200) })).data;
	assert.equal(second.title.length, 80);
	assert.deepEqual((await keeper.list()).data.conversationList.map((one) => one.id), [second.id, first.id]);
	now = 3000;
	assert.equal((await keeper.logStoreGet(first.id).append([{ id: 'e1', time: now, message: { role: 'user', content: 'hello' }, meta: {} }])).code, 0);
	const listed = (await keeper.list()).data.conversationList;
	assert.deepEqual(listed.map((one) => [one.id, one.messageCount]), [[first.id, 1], [second.id, 0]]);
	assert.equal((await keeper.update(first.id, { title: 'named' })).data.title, 'named');
	assert.equal((await keeper.logStoreGet(first.id).load()).data.entryList.length, 1);
	assert.equal((await keeper.remove(first.id)).code, 0);
	assert.equal((await keeper.logStoreGet(first.id).load()).code, -3);
	assert.equal((await keeper.update('none', { title: 'x' })).code, -3);
});

test('a keeper: a branch is a new conversation with the log up to an entry (reserved)', async () => {
	const keeper = conversationKeeperCreate({ id: 'k' });
	const from = (await keeper.create({ title: 'from' })).data;
	const entryList = ['a', 'b', 'c'].map((id) => ({ id, time: 1, message: { role: 'user', content: id }, meta: {} }));
	await keeper.logStoreGet(from.id).append(entryList);
	const branch = (await keeper.fork(from.id, { entryId: 'b' })).data;
	assert.deepEqual(branch.forkOf, { conversationId: from.id, entryId: 'b' });
	assert.equal(branch.messageCount, 2);
	assert.deepEqual((await keeper.logStoreGet(branch.id).load()).data.entryList.map((entry) => entry.id), ['a', 'b']);
	assert.equal((await keeper.logStoreGet(from.id).load()).data.entryList.length, 3);
	assert.equal((await keeper.fork(from.id, { entryId: 'none' })).code, -3);
});

test('the title of a conversation: its first words', () => {
	assert.equal(conversationTitleMake('\n\n  Draw   Kanto as a map \nplease'), 'Draw Kanto as a map');
	assert.equal(conversationTitleMake(''), '');
});

test('a conversation is kept from its first message, and is there again for another page', async () => {
	const table = conversationTableMemoryCreate();
	const storage = storageMemory();
	const clock = { now: 1_000_000 };
	const { store } = storeBuild({ table, storage, clock });
	await settle();
	assert.equal(store.status, 'ready');
	assert.equal(store.currentId, '');
	assert.deepEqual(store.list, []);
	// nothing is kept of a conversation nobody said anything in
	assert.equal((await table.headList()).length, 0);
	await store.session.send('Draw Kanto as a map');
	assert.equal(store.list.length, 1);
	assert.equal(store.list[0].title, 'Draw Kanto as a map');
	assert.equal(store.currentId, store.list[0].id);
	assert.equal(store.list[0].messageCount, 2);
	const conversationId = store.currentId;

	// another page (a reload): the same table, the same storage of the browser
	clock.now += 2 * 24 * 3600 * 1000;
	const seen = [];
	const again = storeBuild({ table, storage, clock, seen, script: ['here again'] });
	await settle();
	await settle();
	assert.equal(again.store.currentId, conversationId);
	assert.deepEqual(again.store.session.entryList.map((entry) => entry.message.role), ['user', 'assistant']);
	await again.store.session.send('and Tohoku');
	// what the model is told: the conversation paused, for how long, and to look again
	const said = seen[0].messages.at(-1).content;
	const text = Array.isArray(said) ? said.map((part) => part.text ?? '').join('\n') : said;
	assert.match(text, /taken up again/);
	assert.match(text, /2 days/);
	assert.match(text, /look again/);
	assert.match(text, /and Tohoku/);
	// the whole log went with it, as it was
	assert.deepEqual(seen[0].messages.map((message) => message.role), ['system', 'user', 'assistant', 'user']);
	const entry = again.store.session.entryList.at(-2);
	assert.equal(entry.meta.resume.kind, 'reloaded');
	assert.equal(entry.meta.text, 'and Tohoku');
	// the next message of the same page says nothing of it
	await again.store.session.send('thanks');
	assert.equal(again.store.session.entryList.at(-2).meta.resume, undefined);
});

test('a new conversation, another opened, one removed', async () => {
	const table = conversationTableMemoryCreate();
	const clock = { now: 5000 };
	const { store } = storeBuild({ table, storage: storageMemory(), clock });
	await settle();
	await store.session.send('first');
	const firstId = store.currentId;
	clock.now += 1000;
	store.startNew();
	assert.equal(store.currentId, '');
	assert.equal(store.session.entryList.length, 0);
	await store.session.send('second');
	const secondId = store.currentId;
	assert.notEqual(secondId, firstId);
	assert.deepEqual(store.list.map((one) => one.title), ['second', 'first']);
	await store.open(firstId);
	assert.equal(store.currentId, firstId);
	assert.equal(store.session.entryList[0].meta.text, 'first');
	assert.equal((await store.rename(firstId, 'the first one')).code, 0);
	assert.equal(store.current.title, 'the first one');
	// the one open removed: a new one is shown
	assert.equal((await store.remove(firstId)).code, 0);
	assert.equal(store.currentId, '');
	assert.deepEqual(store.list.map((one) => one.id), [secondId]);
	assert.equal((await table.entryList(firstId)).length, 0);
	// one removed elsewhere is said, and leaves the list
	await table.entryRemove(secondId);
	await table.headRemove(secondId);
	await store.open(secondId);
	assert.equal(store.currentId, '');
	assert.deepEqual(store.list, []);
	assert.notEqual(store.message, '');
});

test('who only reads: the latest is shown, nothing is said, nothing changed', async () => {
	const table = conversationTableMemoryCreate();
	const clock = { now: 5000 };
	const writer = storeBuild({ table, storage: storageMemory(), clock });
	await settle();
	await writer.store.session.send('kept by its owner');
	const id = writer.store.currentId;
	const reader = storeBuild({ table, storage: storageMemory(), clock, keeperMore: { isReadOnly: true } });
	await settle();
	await settle();
	assert.equal(reader.store.isReadOnly, true);
	assert.equal(reader.store.currentId, id);
	assert.equal(reader.store.session.isReadOnly, true);
	assert.equal(reader.store.session.entryList.length, 2);
	assert.equal((await reader.store.session.send('may I')).code, -8);
	assert.equal(reader.store.session.entryList.length, 2);
	assert.equal((await reader.store.remove(id)).code, -8);
	assert.equal((await reader.store.rename(id, 'x')).code, -8);
	reader.store.startNew();
	assert.equal(reader.store.session, null);
});

test('a keeper that keeps files: a new conversation is made by the first file kept', async () => {
	const table = conversationTableMemoryCreate();
	const clock = { now: 5000 };
	const keptList = [];
	const base = conversationKeeperCreate({ id: 'files', table, timeGet: () => clock.now });
	const keeper = {
		...base,
		isFileKept: true,
		logStoreGet: (id) => ({ ...base.logStoreGet(id), fileKeep: async (file) => { keptList.push([id, file.name]); return { code: 0, message: '', data: { url: 'attachment:abc' } }; }, fileUrlGet: async () => ({ code: 0, message: '', data: { byUrl: {} } }) }),
	};
	const seen = [];
	const store = new ConversationListStore({ keeperGet: () => keeper, storage: storageMemory(), sessionMake: (option) => new AgentSession({ complete: completeBuild(['ok'], seen), ...option }) });
	await settle();
	await store.session.send({ text: 'look at this', attachList: [{ id: 'a', kind: 'image', name: 'map.png', mime: 'image/png', size: 3, url: 'data:image/png;base64,AAAA' }] });
	assert.equal(store.list.length, 1);
	assert.deepEqual(keptList, [[store.currentId, 'map.png']]);
	// named after its first words, though it was made before them
	assert.equal(store.list[0].title, 'look at this');
	assert.equal(JSON.stringify(seen[0].messages).includes('attachment:abc'), true);
});

test('taken up again: when, and what is said', () => {
	assert.equal(resumeStateGet({ timeLast: 0, timeNow: 10, isReloaded: true }), null);
	assert.equal(resumeStateGet({ timeLast: 1000, timeNow: 2000 }), null);
	assert.equal(resumeStateGet({ timeLast: 1000, timeNow: 1000 + 31 * 60000 }).kind, 'paused');
	assert.equal(resumeStateGet({ timeLast: 1000, timeNow: 1000 + 31 * 60000, gapMs: 0 }), null);
	assert.deepEqual(resumeStateGet({ timeLast: 1000, timeNow: 5000, isReloaded: true }), { kind: 'reloaded', gapMs: 4000, timeLast: 1000, timeNow: 5000 });
	assert.equal(durationTextGet(30000), 'less than a minute');
	assert.equal(durationTextGet(5 * 60000), '5 minutes');
	assert.equal(durationTextGet(3 * 3600000), '3 hours');
	assert.equal(durationTextGet(3 * 86400000), '3 days');
	assert.equal(timeTextGet(Date.UTC(2026, 11, 11, 5, 3), 9 * 60), '2026-12-11 14:03 +09');
	assert.equal(timeTextGet(Date.UTC(2026, 11, 11, 5, 3), -330), '2026-12-10 23:33 -05:30');
	const text = resumeTextBuild({ kind: 'reloaded', gapMs: 3 * 86400000, timeLast: 0, timeNow: 3 * 86400000 }, 'Call editorStateGet first.');
	assert.match(text, /3 days/);
	assert.match(text, /Call editorStateGet first\./);
	assert.match(resumeTextBuild({ kind: 'paused', gapMs: 2 * 3600000, timeLast: 0, timeNow: 2 * 3600000 }), /Time has passed/);
});

test('a call of a tool the log ends with and nothing answered is answered before the next turn', async () => {
	const call = (id) => ({ id, type: 'function', function: { name: 'look', arguments: '{}' } });
	const entryList = [
		{ id: 'u', time: 1000, message: { role: 'user', content: 'go' }, meta: { text: 'go' } },
		{ id: 'a', time: 1100, message: { role: 'assistant', content: null, tool_calls: [call('c1'), call('c2')] }, meta: {} },
		{ id: 't', time: 1200, message: { role: 'tool', tool_call_id: 'c1', content: 'seen' }, meta: {} },
	];
	assert.deepEqual(logCallOpenListGet(entryList), [{ id: 'c2', name: 'look' }]);
	assert.deepEqual(logCallOpenListGet(entryList.slice(0, 1)), []);
	assert.deepEqual(logCallOpenListGet([...entryList, { id: 't2', time: 1, message: { role: 'tool', tool_call_id: 'c2', content: 'x' }, meta: {} }]), []);
	const seen = [];
	let kept = [...entryList];
	const session = new AgentSession({
		complete: completeBuild(['done'], seen),
		logStore: { load: async () => ({ code: 0, message: '', data: { entryList: [...kept] } }), append: async (more) => { kept = [...kept, ...more]; return { code: 0, message: '' }; } },
	});
	await session.load();
	await session.send('again');
	assert.deepEqual(seen[0].messages.map((message) => message.role), ['user', 'assistant', 'tool', 'tool', 'user']);
	assert.equal(seen[0].messages[3].tool_call_id, 'c2');
	assert.match(seen[0].messages[3].content, /page was closed/);
	// it is part of the log from then on
	assert.equal(kept[3].meta.isLost, true);
	assert.deepEqual(logCallOpenListGet(kept), []);
});

test('a picture a tool answered is kept as a file where the log keeps files', async () => {
	const { toolAnswerBuild } = await import('../agent/agent-message.js');
	const seen = [];
	const keptList = [];
	const session = new AgentSession({
		complete: completeBuild([[{ id: 'c1', type: 'function', function: { name: 'shot', arguments: '{}' } }], 'I see it'], seen),
		toolList: [{ name: 'shot', description: 'a picture', parameters: { type: 'object', properties: {} }, run: async () => toolAnswerBuild({ width: 2 }, [{ url: 'data:image/png;base64,AAAA', name: 'shot.png' }]) }],
		logStore: {
			load: async () => ({ code: 0, message: '', data: { entryList: [] } }),
			append: async () => ({ code: 0, message: '' }),
			fileKeep: async (file) => { keptList.push(file.name); return { code: 0, message: '', data: { url: 'attachment:shot' } }; },
			fileUrlGet: async () => ({ code: 0, message: '', data: { byUrl: {} } }),
		},
	});
	await session.send('take a picture');
	assert.deepEqual(keptList, ['shot.png']);
	const toolMessage = seen[1].messages.find((message) => message.role === 'tool');
	assert.equal(toolMessage.content[1].image_url.url, 'attachment:shot');
	assert.equal(JSON.stringify(seen[1].messages).includes('base64,AAAA'), false);
	assert.equal(session.entryList.find((entry) => entry.message.role === 'tool').message.content[1].image_url.url, 'attachment:shot');
});

test('an answer of a tool with pictures is told by its mark, whatever copy of the package made it', async () => {
	const { toolAnswerBuild, toolAnswerIs, toolResultContentBuild } = await import('../agent/agent-message.js');
	const made = toolAnswerBuild({ width: 2 }, [{ url: 'data:image/png;base64,AAAA', name: 'shot.png' }]);
	assert.equal(toolAnswerIs(made), true);
	// what another copy of the module makes: the same shape and mark, no instance of this copy's class
	const foreign = { [Symbol.for('react-doc.ai-utils.toolAnswer')]: true, value: { width: 2 }, imageList: [{ url: 'data:image/png;base64,AAAA', name: 'shot.png' }] };
	assert.equal(toolAnswerIs(foreign), true);
	assert.deepEqual(toolResultContentBuild(foreign), toolResultContentBuild(made));
	assert.equal(toolResultContentBuild(foreign)[1].image_url.url, 'data:image/png;base64,AAAA');
	// a value that only looks like one is words
	assert.equal(typeof toolResultContentBuild({ value: 1, imageList: [{ url: 'data:x' }] }), 'string');
	assert.equal(toolAnswerIs(null), false);
});

test('where a kept picture is shown from is followed by what reads it', async () => {
	const { autorun } = await import('mobx');
	const session = new AgentSession({
		complete: completeBuild(['ok']),
		logStore: {
			load: async () => ({ code: 0, message: '', data: { entryList: [] } }),
			append: async () => ({ code: 0, message: '' }),
			fileKeep: async () => ({ code: 0, message: '', data: { url: 'attachment:abc' } }),
			fileUrlGet: async (urlList) => ({ code: 0, message: '', data: { byUrl: Object.fromEntries(urlList.map((url) => [url, { url: `https://files.example/${url.slice(11)}`, validMs: 3600000 }])) } }),
		},
	});
	// what a list reads while it is drawn: '' while the address is asked for, then the address, without asking again
	const seenList = [];
	const dispose = autorun(() => seenList.push(session.fileUrl('attachment:abc')));
	assert.deepEqual(seenList, ['']);
	await new Promise((resolve) => setTimeout(resolve, 20));
	assert.deepEqual(seenList, ['', 'https://files.example/abc']);
	dispose();
});
