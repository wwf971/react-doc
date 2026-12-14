import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CODE_STOPPED, agentTurnRun } from './agent-loop.js';
import {
	accumulatorMessageGet, chunkAccumulatorCreate, chunkApply, completionBuild, contentImageListGet, contentTextGet, entryListBranchGet, toolAnswerBuild, toolArgumentsRead,
	toolResultContentBuild, toolResultTextBuild, usageAdd,
} from './agent-message.js';
import { AgentSession, entryShownListBuild, logStoreMemoryCreate, userMessageBuild } from './AgentSession.js';
import { FileUrlStore, bytesSha256HexGet, fileBytesGet, fileUrlIsShown, messageFileKeep } from './agent-file.js';

// a model that answers by a script: each entry is the message of one step
function modelMake(stepList) {
	const requestList = [];
	let index = 0;
	const complete = async (request, { onChunk, signal }) => {
		requestList.push(JSON.parse(JSON.stringify(request)));
		const step = stepList[index];
		index += 1;
		if (!step) return { code: -1, message: 'the script of the model has no more steps', data: null };
		if (step.failure) return step.failure;
		const message = step.message;
		for (const word of String(message.content ?? '').split(/(?<= )/).filter(Boolean)) {
			if (signal?.aborted) return { code: CODE_STOPPED, message: 'stopped', data: null };
			onChunk({ id: 'c1', model: 'model-x', choices: [{ index: 0, delta: { content: word } }] });
			if (step.wait) await step.wait();
		}
		(message.tool_calls ?? []).forEach((call, callIndex) => {
			onChunk({ choices: [{ index: 0, delta: { tool_calls: [{ index: callIndex, id: call.id, function: { name: call.function.name, arguments: '' } }] } }] });
			onChunk({ choices: [{ index: 0, delta: { tool_calls: [{ index: callIndex, function: { arguments: call.function.arguments } }] } }] });
		});
		return { code: 0, message: '', data: { id: 'c1', model: 'model-x', choices: [{ index: 0, message, finish_reason: message.tool_calls ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } } };
	};
	return { complete, requestList };
}

const call = (id, name, args) => ({ id, type: 'function', function: { name, arguments: JSON.stringify(args) } });

test('chunks add up to the message of an answer', () => {
	const accumulator = chunkAccumulatorCreate();
	chunkApply(accumulator, { id: 'x', model: 'm', choices: [{ delta: { role: 'assistant', content: 'Hel' } }] });
	chunkApply(accumulator, { choices: [{ delta: { content: 'lo' } }] });
	chunkApply(accumulator, { choices: [{ delta: { tool_calls: [{ index: 0, id: 't1', function: { name: 'look', arguments: '{"a"' } }] } }] });
	chunkApply(accumulator, { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: ':1}' } }] }, finish_reason: 'tool_calls' }], usage: { total_tokens: 3 } });
	assert.deepEqual(accumulatorMessageGet(accumulator), { role: 'assistant', content: 'Hello', tool_calls: [{ id: 't1', type: 'function', function: { name: 'look', arguments: '{"a":1}' } }] });
	const completion = completionBuild(accumulator);
	assert.equal(completion.choices[0].finish_reason, 'tool_calls');
	assert.deepEqual(completion.usage, { total_tokens: 3 });
	assert.deepEqual(toolArgumentsRead('{"a":1}'), { code: 0, message: '', data: { a: 1 } });
	assert.equal(toolArgumentsRead('[1]').code, -1);
	assert.equal(toolArgumentsRead('').code, 0);
	assert.deepEqual(usageAdd({ prompt_tokens: 1 }, { prompt_tokens: 2, total_tokens: 4 }), { prompt_tokens: 3, completion_tokens: 0, total_tokens: 4 });
	assert.ok(toolResultTextBuild('x'.repeat(50), 10).startsWith('xxxxxxxxxx\n… (cut: 40'));
});

test('a turn: the model is asked, its tools run here, until it answers', async () => {
	const model = modelMake([
		{ message: { role: 'assistant', content: null, tool_calls: [call('t1', 'focusGet', {}), call('t2', 'nope', {}), call('t3', 'fail', { why: 'x' })] } },
		{ message: { role: 'assistant', content: 'It is a CV.' } },
	]);
	const eventList = [];
	const result = await agentTurnRun({
		complete: model.complete, messageList: [{ role: 'user', content: 'what is open?' }], request: { model: 'model-x' },
		toolList: [
			{ name: 'focusGet', description: 'what is open', parameters: { type: 'object', properties: {} }, run: () => ({ path: '/example/cv/general' }) },
			{ name: 'fail', description: 'fails', run: () => { throw new Error('no'); } },
		],
		onEvent: (event) => eventList.push(event.type),
	});
	assert.equal(result.code, 0);
	assert.equal(result.data.stepCount, 2);
	assert.equal(result.data.finishReason, 'stop');
	assert.deepEqual(result.data.messageList.map((one) => one.role), ['assistant', 'tool', 'tool', 'tool', 'assistant']);
	assert.equal(result.data.messageList[1].content, '{"path":"/example/cv/general"}');
	assert.match(result.data.messageList[2].content, /no tool named nope/);
	assert.equal(result.data.messageList[3].content, '{"error":"no"}');
	assert.deepEqual(result.data.usage, { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 });
	// the second request carries what the first step made, and the tools as a request names them
	assert.equal(model.requestList[1].messages.length, 5);
	assert.equal(model.requestList[0].tools[0].function.name, 'focusGet');
	assert.equal(model.requestList[0].stream, true);
	assert.equal(model.requestList[0].model, 'model-x');
	assert.deepEqual(eventList.filter((type) => type !== 'delta'), ['step', 'message', 'toolStart', 'toolEnd', 'toolStart', 'toolEnd', 'toolStart', 'toolEnd', 'step', 'message']);
});

test('an answer cut at its length limit, a declined one, arguments that do not fit', async () => {
	let ran = 0;
	const toolList = [{ name: 'write', parameters: { type: 'object', properties: { path: { type: 'string' }, size: { type: 'integer' } }, required: ['path'] }, run: () => { ran += 1; return 'ok'; } }];
	const cut = { code: 0, data: { choices: [{ message: { role: 'assistant', content: null, tool_calls: [call('t1', 'write', { path: 'a' })] }, finish_reason: 'length' }] } };
	const cutResult = await agentTurnRun({ complete: async () => cut, messageList: [], toolList });
	assert.equal(cutResult.code, -10);
	assert.equal(cutResult.data.reason, 'length');
	assert.equal(ran, 0);
	// the call that was not run is answered all the same, so the log stays one that can be sent again
	assert.deepEqual(cutResult.data.messageList.map((one) => one.role), ['assistant', 'tool']);
	assert.match(cutResult.data.messageList[1].content, /not run/);
	const declined = { code: 0, data: { choices: [{ message: { role: 'assistant', content: '', refusal: 'This request was declined.' }, finish_reason: 'content_filter' }] } };
	const declinedResult = await agentTurnRun({ complete: async () => declined, messageList: [], toolList });
	assert.equal(declinedResult.code, -8);
	assert.equal(declinedResult.message, 'This request was declined.');
	const model = modelMake([
		{ message: { role: 'assistant', content: null, tool_calls: [call('t1', 'write', { size: 3 }), call('t2', 'write', { path: 'a', size: 'big' }), call('t3', 'write', { path: 'a', size: 3 })] } },
		{ message: { role: 'assistant', content: 'done' } },
	]);
	const fit = await agentTurnRun({ complete: model.complete, messageList: [], toolList });
	assert.equal(ran, 1);
	assert.match(fit.data.messageList[1].content, /the argument path is required/);
	assert.match(fit.data.messageList[2].content, /the argument size is of type integer/);
	assert.equal(fit.data.messageList[3].content, 'ok');
	// what an answer carries beyond its words is sent back as it came
	const kept = { code: 0, data: { choices: [{ message: { role: 'assistant', content: null, tool_calls: [call('t1', 'write', { path: 'a' })], x_replay: { provider: 'p', content: [{ type: 'thinking', signature: 's' }] } }, finish_reason: 'tool_calls' }] } };
	const requestList = [];
	let count = 0;
	await agentTurnRun({
		complete: async (request) => { requestList.push(JSON.parse(JSON.stringify(request))); count += 1; return count === 1 ? kept : { code: 0, data: { choices: [{ message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }] } }; },
		messageList: [{ role: 'user', content: 'go' }], toolList,
	});
	assert.deepEqual(requestList[1].messages[1].x_replay, { provider: 'p', content: [{ type: 'thinking', signature: 's' }] });
});

test('a turn that fails, and one that never ends', async () => {
	const failed = await agentTurnRun({ complete: modelMake([{ failure: { code: -8, message: 'the key is refused', data: { reason: 'keyRefused' } } }]).complete, messageList: [] });
	assert.equal(failed.code, -8);
	assert.equal(failed.data.finishReason, 'error');
	const loop = { message: { role: 'assistant', content: null, tool_calls: [call('t', 'again', {})] } };
	const endless = await agentTurnRun({ complete: modelMake([loop, loop, loop]).complete, messageList: [], toolList: [{ name: 'again', run: () => 'ok' }], stepMax: 3 });
	assert.equal(endless.code, 0);
	assert.equal(endless.data.finishReason, 'stepMax');
	assert.equal(endless.data.stepCount, 3);
});

test('what the person sent, as a message', async () => {
	assert.deepEqual((await userMessageBuild('hello')).message, { role: 'user', content: 'hello' });
	const built = await userMessageBuild({
		text: 'compare with this', partList: [{ type: 'text', text: 'compare ' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,AA' } }, { type: 'text', text: ' with this' }],
		attachList: [{ id: 'a1', kind: 'image', name: 'shot.png', mime: 'image/png', size: 3, url: 'data:image/png;base64,BB' }, { id: 'a2', kind: 'text', name: 'note.txt', text: 'a note' }],
		refList: [{ kind: 'cv', id: '/example/cv/general', label: 'CV general' }, { kind: 'cv', id: 'gone', label: 'Gone' }],
	}, async (reference) => (reference.id === 'gone' ? { code: -3, message: 'none' } : { code: 0, data: { text: 'name: Yamada' } }));
	assert.deepEqual(built.message.content.map((part) => part.type), ['text', 'image_url', 'text', 'text', 'image_url', 'text']);
	assert.equal(built.message.content[0].text, '[CV general]\nname: Yamada');
	assert.equal(built.message.content[2].text, '[note.txt]\na note');
	assert.deepEqual(built.meta.refList.map((one) => one.isResolved), [true, false]);
	assert.deepEqual(built.meta.attachList[0], { id: 'a1', kind: 'image', name: 'shot.png', mime: 'image/png', size: 3 });
	assert.equal(built.meta.text, 'compare with this');
});

test('a picture the host made says what it shows, in front of it', async () => {
	const built = await userMessageBuild({
		text: 'make this part tighter',
		attachList: [{ id: 'a1', kind: 'image', name: 'cv-part.png', mime: 'image/png', size: 3, url: 'data:image/png;base64,BB', note: '  A picture of the document "CV": its part 学歴・職歴.  ' }, { id: 'a2', kind: 'image', name: 'own.png', url: 'data:image/png;base64,CC' }],
	});
	assert.deepEqual(built.message.content.map((part) => part.type), ['text', 'image_url', 'image_url', 'text']);
	assert.equal(built.message.content[0].text, '[cv-part.png: the next picture] A picture of the document "CV": its part 学歴・職歴.');
	assert.equal(built.meta.attachList[0].note, 'A picture of the document "CV": its part 学歴・職歴.');
	assert.equal('note' in built.meta.attachList[1], false);
});

test('a session: the log, what is happening now, the store of the log', async () => {
	const store = logStoreMemoryCreate();
	const model = modelMake([
		{ message: { role: 'assistant', content: null, tool_calls: [call('t1', 'focusGet', {})] } },
		{ message: { role: 'assistant', content: 'A CV is open.' } },
		{ message: { role: 'assistant', content: 'Yes.' } },
	]);
	let focus = '/example/cv/general';
	const session = new AgentSession({
		complete: model.complete, logStore: store, systemTextGet: () => `You comment on what is open (first: ${focus}).`, contextTextGet: () => `[Open now: ${focus}]`,
		requestGet: () => ({ model: 'model-x' }),
		toolListGet: () => [{ name: 'focusGet', description: '', run: () => ({ path: focus }) }],
	});
	const seenList = [];
	session.option.onEvent = () => seenList.push(session.streaming ? { text: session.streaming.text, run: session.streaming.toolRunList.map((run) => run.state).join(',') } : null);
	const result = await session.send('what is open?');
	assert.equal(result.code, 0);
	assert.equal(session.status, 'idle');
	assert.equal(session.streaming, null);
	assert.deepEqual(session.entryList.map((entry) => entry.message.role), ['user', 'assistant', 'tool', 'assistant']);
	assert.equal(session.entryList[3].meta.model, 'model-x');
	assert.deepEqual(session.usage, { prompt_tokens: 20, completion_tokens: 10, total_tokens: 30 });
	assert.ok(seenList.some((seen) => seen?.run === 'running') && seenList.some((seen) => seen?.run === 'done') && seenList.some((seen) => seen?.text === 'A CV '));
	// the system text is sent first and is no entry
	assert.deepEqual(model.requestList[0].messages[0], { role: 'system', content: 'You comment on what is open (first: /example/cv/general).' });
	assert.deepEqual(model.requestList[0].messages[1].content, [{ type: 'text', text: '[Open now: /example/cv/general]' }, { type: 'text', text: 'what is open?' }]);
	assert.equal((await store.load()).data.entryList.length, 4);
	focus = '/example/we/general';
	await session.send('sure?');
	// the system text stays what it was at the first turn; what is new goes with the new message
	assert.equal(model.requestList[2].messages[0].content, 'You comment on what is open (first: /example/cv/general).');
	assert.equal(model.requestList[2].messages[5].content[0].text, '[Open now: /example/we/general]');
	// and everything sent before is sent again exactly as it was
	assert.deepEqual(model.requestList[2].messages.slice(0, 5), model.requestList[1].messages.concat([{ role: 'assistant', content: 'A CV is open.' }]).slice(0, 5));
	assert.equal(model.requestList[2].messages.length, 6);
	const shown = entryShownListBuild(session.entryList);
	assert.deepEqual(shown.map((one) => one.role), ['user', 'assistant', 'assistant', 'user', 'assistant']);
	assert.deepEqual(shown[1].toolList, [{ id: 't1', name: 'focusGet', argumentsText: '{}', resultText: '{"path":"/example/cv/general"}', resultImageList: [], isDone: true, isError: false, isDeclined: false }]);
	// read again from its store by another session
	const again = new AgentSession({ complete: model.complete, logStore: store });
	await again.load();
	assert.equal(again.entryList.length, 6);
	assert.deepEqual(again.usage, { prompt_tokens: 30, completion_tokens: 15, total_tokens: 45 });
	await again.clear();
	assert.equal((await store.load()).data.entryList.length, 0);
});

test('a session stopped, and one whose model fails', async () => {
	let release;
	const gate = new Promise((resolve) => { release = resolve; });
	const model = modelMake([{ message: { role: 'assistant', content: 'one two three four' }, wait: () => gate }]);
	const session = new AgentSession({ complete: model.complete });
	const pending = session.send('count');
	await new Promise((resolve) => setTimeout(resolve, 5));
	assert.equal(session.status, 'running');
	assert.equal((await session.send('again')).code, -2);
	session.stop();
	release();
	const stopped = await pending;
	assert.equal(stopped.code, CODE_STOPPED);
	assert.equal(session.status, 'idle');
	assert.deepEqual(session.entryList.map((entry) => [entry.message.role, entry.meta.isPartial === true]), [['user', false], ['assistant', true]]);
	assert.equal(session.entryList[1].message.content, 'one ');
	const broken = new AgentSession({ complete: modelMake([{ failure: { code: -8, message: 'the key is refused' } }]).complete });
	const failed = await broken.send('hi');
	assert.equal(failed.code, -8);
	assert.equal(broken.status, 'error');
	assert.equal(broken.statusMessage, 'the key is refused');
	assert.equal(broken.entryList.length, 1);
	// a store that refuses is said, and the conversation goes on
	const refusing = new AgentSession({ complete: modelMake([{ message: { role: 'assistant', content: 'ok' } }]).complete, logStore: { load: async () => ({ code: 0, data: { entryList: [] } }), append: async () => ({ code: -10, message: 'too large' }) } });
	assert.equal((await refusing.send('hi')).code, 0);
	assert.equal(refusing.logMessage, 'too large');
});

test('a message written by somebody else says who wrote it, and a file that cannot be read is named', async () => {
	const visitor = await userMessageBuild({ text: 'is this the latest draft?', author: { kind: 'visitor', name: 'Ann' }, meta: { roomSeq: 7 } });
	assert.equal(visitor.message.content, 'Ann wrote:\nis this the latest draft?', 'words alone stay one text, the author in front');
	assert.deepEqual(visitor.meta, { text: 'is this the latest draft?', author: { kind: 'visitor', name: 'Ann' }, roomSeq: 7 }, 'what the list draws, who wrote it, and what the host keeps beside it');
	const unnamed = await userMessageBuild({ text: 'hello', author: { kind: 'visitor' } });
	assert.equal(unnamed.message.content, 'Somebody else wrote:\nhello');
	const filed = await userMessageBuild({ text: 'see the archive', attachList: [{ id: 'a1', kind: 'file', name: 'archive.zip', mime: 'application/zip', size: 2048 }] });
	assert.deepEqual(filed.message.content, [
		{ type: 'text', text: '[archive.zip] a file of the type application/zip, 2048 bytes: its content is not given here' },
		{ type: 'text', text: 'see the archive' },
	]);
	assert.deepEqual(filed.meta.attachList, [{ id: 'a1', kind: 'file', name: 'archive.zip', mime: 'application/zip', size: 2048 }]);
});

test('a branch keeps the log up to an entry, with the answers of the tools it called', () => {
	const entryList = [
		{ id: 'u1', message: { role: 'user', content: 'weather?' } },
		{ id: 'a1', message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'weather', arguments: '{}' } }] } },
		{ id: 't1', message: { role: 'tool', tool_call_id: 'c1', content: 'sunny' } },
		{ id: 'a2', message: { role: 'assistant', content: 'Sunny.' } },
		{ id: 'u2', message: { role: 'user', content: 'and tomorrow?' } },
	];
	assert.deepEqual(entryListBranchGet(entryList, 'a1').map((entry) => entry.id), ['u1', 'a1', 't1'], 'an answer calling a tool keeps what the tool answered');
	assert.deepEqual(entryListBranchGet(entryList, 'a2').map((entry) => entry.id), ['u1', 'a1', 't1', 'a2']);
	assert.deepEqual(entryListBranchGet(entryList, 'u2', { isEntryKept: false }).map((entry) => entry.id), ['u1', 'a1', 't1', 'a2'], 'a message said again otherwise: what was before it');
	assert.deepEqual(entryListBranchGet(entryList, 'u1', { isEntryKept: false }), []);
	assert.equal(entryListBranchGet(entryList, 'none'), null);
});

test('an answer keeps where its key came from, when the service says it', async () => {
	const session = new AgentSession({
		complete: async () => ({ code: 0, message: '', data: { model: 'p/m', x_key: { source: 'group', label: 'Team' }, choices: [{ index: 0, message: { role: 'assistant', content: 'hi' }, finish_reason: 'stop' }] } }),
	});
	await session.send('hello');
	const answer = session.entryList.find((entry) => entry.message.role === 'assistant');
	assert.deepEqual([answer.meta.model, answer.meta.keySource, answer.meta.keyLabel], ['p/m', 'group', 'Team']);
});

// ---------- the files of a log ----------

const PICTURE_LINE = 'data:image/png;base64,iVBORw0KGgo=';
const PICTURE_OVER = 'data:image/jpeg;base64,/9j/4AAQ';

// a store of the log that keeps files: each named kept:{name}; gone.png is kept no more
function logStoreFileMake({ isRefused = false } = {}) {
	const keptList = [];
	const askedList = [];
	const store = {
		...logStoreMemoryCreate(),
		fileKeep: async (file) => {
			keptList.push(file);
			if (isRefused) return { code: -9, message: 'the place of the files is not reached', data: null };
			return { code: 0, message: '', data: { url: `kept:${file.name}` } };
		},
		fileUrlGet: async (urlList) => {
			askedList.push(urlList);
			const byUrl = {};
			for (const url of urlList) if (url !== 'kept:gone.png') byUrl[url] = { url: `https://files.example/${url.slice('kept:'.length)}`, validMs: 0 };
			return { code: 0, message: '', data: { byUrl } };
		},
	};
	return { store, keptList, askedList };
}

test('a picture and a file of a message are kept as files where the log keeps files: the message names them', async () => {
	const { store, keptList } = logStoreFileMake();
	const model = modelMake([{ message: { role: 'assistant', content: 'A floor plan.' } }]);
	const session = new AgentSession({ complete: model.complete, logStore: store });
	const blob = new Blob(['%PDF-1.7 the notes'], { type: 'application/pdf' });
	await session.send({
		text: 'look at plan.png',
		partList: [{ type: 'text', text: 'look at ' }, { type: 'image_url', image_url: { url: PICTURE_LINE }, name: 'plan.png' }],
		attachList: [
			{ id: 'a1', kind: 'image', name: 'photo.jpg', mime: 'image/jpeg', size: 12, url: PICTURE_OVER },
			{ id: 'a2', kind: 'file', name: 'notes.pdf', mime: 'application/pdf', size: blob.size, blob },
		],
	});
	assert.deepEqual(keptList.map((one) => [one.name, one.mime, Boolean(one.url || one.blob)]), [['plan.png', 'image/png', true], ['photo.jpg', 'image/jpeg', true], ['notes.pdf', 'application/pdf', true]]);
	// the request names them: no byte of a picture travels with it, every turn
	const asked = JSON.stringify(model.requestList[0]);
	assert.ok(!asked.includes('base64') && asked.includes('kept:plan.png') && asked.includes('kept:photo.jpg'));
	const content = session.entryList[0].message.content;
	assert.deepEqual(content.filter((part) => part.type === 'image_url'), [{ type: 'image_url', image_url: { url: 'kept:photo.jpg' } }, { type: 'image_url', image_url: { url: 'kept:plan.png' } }]);
	assert.ok(content.some((part) => part.type === 'text' && part.text.startsWith('[notes.pdf] a file of the type application/pdf')));
	assert.deepEqual(session.entryList[0].meta.attachList, [
		{ id: 'a1', kind: 'image', name: 'photo.jpg', mime: 'image/jpeg', size: 12, url: 'kept:photo.jpg' },
		{ id: 'a2', kind: 'file', name: 'notes.pdf', mime: 'application/pdf', size: blob.size, url: 'kept:notes.pdf' },
	]);
	assert.equal(session.fileMessage, '');
	// the log of the store holds the names too
	const loaded = await store.load();
	assert.ok(!JSON.stringify(loaded.data.entryList).includes('base64'));
});

test('every asset of a message is kept once, and listed beside it in the order it was put in', async () => {
	const { store, keptList } = logStoreFileMake();
	const model = modelMake([{ message: { role: 'assistant', content: 'Seen.' } }]);
	const session = new AgentSession({ complete: model.complete, logStore: store });
	await session.send({
		text: 'look at plan.png',
		partList: [{ type: 'text', text: 'look at ' }, { type: 'image_url', image_url: { url: PICTURE_LINE }, id: 'l1', name: 'plan.png' }],
		attachList: [{ id: 'a1', kind: 'image', name: 'photo.jpg', mime: 'image/jpeg', size: 12, url: PICTURE_OVER, place: 'over' }],
		assetList: [
			{ id: 'a1', kind: 'image', name: 'photo.jpg', mime: 'image/jpeg', size: 12, url: PICTURE_OVER, width: 30, height: 20, place: 'over' },
			{ id: 'l1', kind: 'image', name: 'plan.png', mime: 'image/png', size: 9, url: PICTURE_LINE, place: 'line' },
		],
		textPartList: [{ type: 'text', text: 'look at ' }, { type: 'asset', id: 'l1', name: 'plan.png' }],
	});
	// the picture of the text is named by its part and by the list: kept once
	assert.deepEqual(keptList.map((one) => one.name), ['plan.png', 'photo.jpg']);
	const meta = session.entryList[0].meta;
	assert.deepEqual(meta.attachList, [
		{ id: 'a1', kind: 'image', name: 'photo.jpg', mime: 'image/jpeg', size: 12, url: 'kept:photo.jpg', width: 30, height: 20, place: 'over' },
		{ id: 'l1', kind: 'image', name: 'plan.png', mime: 'image/png', size: 9, url: 'kept:plan.png', place: 'line' },
	]);
	assert.deepEqual(meta.textPartList, [{ type: 'text', text: 'look at ' }, { type: 'asset', id: 'l1', name: 'plan.png' }]);
	// the model reads each picture once
	assert.deepEqual(session.entryList[0].message.content.filter((part) => part.type === 'image_url').map((part) => part.image_url.url), ['kept:photo.jpg', 'kept:plan.png']);
});

test('a picture the store of the log did not keep stays in its message as its bytes, and that is said', async () => {
	const { store } = logStoreFileMake({ isRefused: true });
	const model = modelMake([{ message: { role: 'assistant', content: 'ok' } }]);
	const session = new AgentSession({ complete: model.complete, logStore: store });
	await session.send({ text: 'this', partList: [{ type: 'text', text: 'this ' }, { type: 'image_url', image_url: { url: PICTURE_LINE }, name: 'plan.png' }], attachList: [] });
	assert.deepEqual(session.entryList[0].message.content[1], { type: 'image_url', image_url: { url: PICTURE_LINE } });
	assert.match(session.fileMessage, /^plan\.png was not kept as a file \(the place of the files is not reached\): sent inside the message$/);
	// a log that keeps no files: a picture as it came, its name not sent
	const plain = await messageFileKeep({ partList: [{ type: 'image_url', image_url: { url: PICTURE_LINE }, name: 'x.png' }] }, null);
	assert.equal(plain.failList.length, 0);
	const built = await userMessageBuild(plain.input);
	assert.deepEqual(built.message.content, [{ type: 'image_url', image_url: { url: PICTURE_LINE } }]);
});

test('where a file a message names is shown from: asked of the keeper once, all of a render together', async () => {
	const { store, askedList } = logStoreFileMake();
	const session = new AgentSession({ complete: async () => ({ code: -1, message: 'no model' }), logStore: store });
	assert.equal(session.fileUrl(PICTURE_LINE), PICTURE_LINE);
	assert.equal(session.fileUrl('kept:plan.png'), '');
	assert.equal(session.fileUrl('kept:gone.png'), '');
	await new Promise((resolve) => setTimeout(resolve, 5));
	assert.deepEqual(askedList, [['kept:plan.png', 'kept:gone.png']]);
	assert.equal(session.fileUrl('kept:plan.png'), 'https://files.example/plan.png');
	assert.equal(session.fileUrl('kept:gone.png'), null);
	assert.equal(askedList.length, 1);
	// a store that says nothing of its files: a name is shown as nothing
	assert.equal(new FileUrlStore(null).get('kept:plan.png'), null);
	// an address valid a while is asked for again before it ends
	let count = 0;
	const expiring = new FileUrlStore(async (urlList) => {
		count += 1;
		return { code: 0, message: '', data: { byUrl: Object.fromEntries(urlList.map((url) => [url, { url: `https://x/${count}`, validMs: 30 * 1000 }])) } };
	});
	expiring.get('kept:a');
	await new Promise((resolve) => setTimeout(resolve, 5));
	assert.equal(expiring.get('kept:a'), 'https://x/1');
	await new Promise((resolve) => setTimeout(resolve, 5));
	assert.equal(count, 2);
	assert.equal(expiring.get('kept:a'), 'https://x/2');
	assert.ok(fileUrlIsShown('blob:http://x/1') && !fileUrlIsShown('attachment:00'));
});

test('the bytes of a file, and the hash a keeper may name it by', async () => {
	const bytes = await fileBytesGet({ url: 'data:text/plain;base64,aGVsbG8=' });
	assert.equal(new TextDecoder().decode(bytes), 'hello');
	assert.equal(new TextDecoder().decode(await fileBytesGet({ blob: new Blob(['hello']) })), 'hello');
	assert.equal(await bytesSha256HexGet(bytes), '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
	assert.equal(await fileBytesGet({ name: 'nothing' }), null);
});

test('a tool that answers pictures: its tool message carries them as parts', async () => {
	const picture = 'data:image/png;base64,AAAA';
	assert.equal(toolResultContentBuild({ a: 1 }), '{"a":1}');
	assert.equal(toolResultContentBuild(toolAnswerBuild({ a: 1 })), '{"a":1}', 'no picture: words alone');
	assert.deepEqual(toolResultContentBuild(toolAnswerBuild({ width: 4 }, [{ url: picture, name: 'map.png' }])), [
		{ type: 'text', text: '{"width":4}' }, { type: 'image_url', image_url: { url: picture }, name: 'map.png' },
	]);
	const model = modelMake([
		{ message: { role: 'assistant', content: null, tool_calls: [call('t1', 'shot', {})] } },
		{ message: { role: 'assistant', content: 'I see it.' } },
	]);
	const session = new AgentSession({ complete: model.complete, toolList: [{ name: 'shot', run: () => toolAnswerBuild({ width: 4 }, [{ url: picture }]) }] });
	await session.send('look');
	const toolMessage = session.entryList[2].message;
	assert.equal(toolMessage.role, 'tool');
	assert.equal(contentTextGet(toolMessage.content), '{"width":4}');
	assert.deepEqual(contentImageListGet(toolMessage.content), [picture]);
	// the model is sent the picture with the answer of the tool
	assert.deepEqual(model.requestList[1].messages[2].content[1], { type: 'image_url', image_url: { url: picture } });
	const shown = entryShownListBuild(session.entryList);
	assert.deepEqual(shown[1].toolList[0].resultImageList, [picture]);
	assert.equal(shown[1].toolList[0].resultText, '{"width":4}');
});

test('a tool the person is asked about first: allowed it runs, declined it does not', async () => {
	const ranList = [];
	const toolList = [
		{ name: 'mapDelete', parameters: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] }, confirmGet: (args) => ({ title: `Delete ${args.id}?`, isDanger: true }), run: (args) => { ranList.push(args.id); return { deleted: args.id }; } },
		{ name: 'mapRead', run: () => 'a map' },
	];
	const script = () => modelMake([
		{ message: { role: 'assistant', content: null, tool_calls: [call('t1', 'mapRead', {}), call('t2', 'mapDelete', { id: 'a' }), call('t3', 'mapDelete', {})] } },
		{ message: { role: 'assistant', content: 'Done.' } },
	]);
	// nobody to ask: a call that is to be confirmed is not run; one that is not runs
	const alone = await agentTurnRun({ complete: script().complete, messageList: [], toolList });
	assert.deepEqual(ranList, []);
	assert.equal(alone.data.messageList[1].content, 'a map');
	assert.match(alone.data.messageList[2].content, /nobody can be asked/);
	assert.match(alone.data.messageList[3].content, /the argument id is required/, 'arguments are checked before anybody is asked');
	// asked through the session: the turn waits, the answer decides
	const eventList = [];
	const session = new AgentSession({ complete: script().complete, toolList, onEvent: (event) => eventList.push(event.type) });
	const sent = session.send('delete a');
	await new Promise((resolve) => setTimeout(resolve, 5));
	assert.equal(session.status, 'running');
	assert.deepEqual({ ...session.confirmPending, confirm: { ...session.confirmPending.confirm } }, { id: 't2', call: { id: 't2', name: 'mapDelete', args: { id: 'a' } }, confirm: { title: 'Delete a?', isDanger: true } });
	assert.equal(session.streaming.toolRunList.find((run) => run.id === 't2').state, 'confirming');
	session.confirmAnswer(true);
	await sent;
	assert.deepEqual(ranList, ['a']);
	assert.equal(session.confirmPending, null);
	assert.ok(eventList.includes('toolConfirm'));
	// declined: not run, the model is told, the turn goes on to its answer
	const sessionNo = new AgentSession({ complete: script().complete, toolList });
	const sentNo = sessionNo.send('delete a');
	await new Promise((resolve) => setTimeout(resolve, 5));
	sessionNo.confirmAnswer(false);
	await sentNo;
	assert.deepEqual(ranList, ['a'], 'not run again');
	const declined = sessionNo.entryList.find((entry) => entry.message.tool_call_id === 't2');
	assert.match(declined.message.content, /the person declined it/);
	assert.deepEqual(declined.meta, { isError: true, isDeclined: true });
	assert.equal(entryShownListBuild(sessionNo.entryList)[1].toolList[1].isDeclined, true);
	assert.equal(sessionNo.entryList.at(-1).message.content, 'Done.');
	// stopping the turn while it waits declines it
	const sessionStop = new AgentSession({ complete: script().complete, toolList });
	const sentStop = sessionStop.send('delete a');
	await new Promise((resolve) => setTimeout(resolve, 5));
	sessionStop.stop();
	const stopped = await sentStop;
	assert.equal(stopped.code, CODE_STOPPED);
	assert.equal(sessionStop.confirmPending, null);
	assert.deepEqual(ranList, ['a']);
	// every call of the message is answered, also what was not run
	assert.equal(sessionStop.entryList.filter((entry) => entry.message.role === 'tool').length, 3);
});
