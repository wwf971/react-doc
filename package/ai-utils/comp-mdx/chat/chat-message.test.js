import assert from 'node:assert/strict';
import { test } from 'node:test';
import { userMessageBuild } from '../agent/AgentSession.js';
import { contextUsageBuild, ratioText, tokenCountText } from './chat-context.js';
import { answerModelViewBuild, codeTextPretty, pendingViewBuild, personViewBuild, toolErrorTextGet, toolStateGet, usageTextGet } from './chat-message.js';

const PIXEL_A = 'data:image/png;base64,AAAA';
const PIXEL_B = 'data:image/png;base64,BBBB';

test('the message of a person is drawn from what they typed, not from what the model reads', async () => {
	const built = await userMessageBuild({
		text: 'look at image.png with Getting started',
		partList: [{ type: 'text', text: 'look at ' }, { type: 'image_url', image_url: { url: PIXEL_B }, id: 'l1', name: 'image.png' }, { type: 'text', text: ' with Getting started' }],
		attachList: [
			{ id: 'b1', kind: 'image', name: 'photo.png', mime: 'image/png', size: 3, url: PIXEL_A, place: 'over' },
			{ id: 'b2', kind: 'text', name: 'a.txt', mime: 'text/plain', size: 5, text: 'alpha', place: 'over' },
		],
		assetList: [
			{ id: 'b1', kind: 'image', name: 'photo.png', mime: 'image/png', size: 3, url: PIXEL_A, width: 3, height: 1, place: 'over' },
			{ id: 'l1', kind: 'image', name: 'image.png', mime: 'image/png', size: 4, url: PIXEL_B, place: 'line' },
			{ id: 'b2', kind: 'text', name: 'a.txt', mime: 'text/plain', size: 5, place: 'over' },
		],
		textPartList: [{ type: 'text', text: 'look at ' }, { type: 'asset', id: 'l1', name: 'image.png' }, { type: 'text', text: ' with ' }, { type: 'ref', kind: 'doc', id: 'doc-1', label: 'Getting started' }],
		refList: [{ kind: 'doc', id: 'doc-1', label: 'Getting started' }],
	}, async () => ({ code: 0, data: { text: 'the words of the document' } }), '[the reader is on the home page]');
	// the model reads each picture once: the one with the message in front, the one of the text where it stood
	assert.deepEqual(built.message.content.filter((part) => part.type === 'image_url').map((part) => part.image_url.url), [PIXEL_A, PIXEL_B]);
	const view = personViewBuild({ id: 'e1', time: 1, message: built.message, meta: built.meta });
	// neither what was true then nor what the reference resolved to was typed
	assert.equal(view.text, 'look at image.png with Getting started');
	assert.deepEqual(view.textPartList.map((part) => part.type), ['text', 'asset', 'text', 'ref']);
	// every asset, in the order put in; a picture sent as its bytes drawn from its part
	assert.deepEqual(view.assetList, [
		{ id: 'b1', kind: 'image', name: 'photo.png', mime: 'image/png', size: 3, width: 3, height: 1, place: 'over', url: PIXEL_A },
		{ id: 'l1', kind: 'image', name: 'image.png', mime: 'image/png', size: 4, place: 'line', url: PIXEL_B },
		{ id: 'b2', kind: 'text', name: 'a.txt', mime: 'text/plain', size: 5, place: 'over' },
	]);
	assert.deepEqual(view.refList, [{ kind: 'doc', id: 'doc-1', label: 'Getting started', isResolved: true }]);
});

test('a message whose pictures and files were kept as files: each asset names its file', async () => {
	const built = await userMessageBuild({
		text: 'compare',
		partList: [{ type: 'text', text: 'compare ' }, { type: 'image_url', image_url: { url: 'attachment:bb' }, name: 'b.png' }],
		attachList: [
			{ id: 'a1', kind: 'image', name: 'a.png', mime: 'image/png', size: 3, url: 'attachment:aa' },
			{ id: 'a2', kind: 'file', name: 'notes.pdf', mime: 'application/pdf', size: 9, url: 'attachment:cc' },
		],
		assetList: [
			{ id: 'a1', kind: 'image', name: 'a.png', mime: 'image/png', size: 3, url: 'attachment:aa', place: 'over' },
			{ id: 'a3', kind: 'image', name: 'b.png', mime: 'image/png', size: 3, url: 'attachment:bb', place: 'line' },
			{ id: 'a2', kind: 'file', name: 'notes.pdf', mime: 'application/pdf', size: 9, url: 'attachment:cc', place: 'over' },
		],
		textPartList: [{ type: 'text', text: 'compare ' }, { type: 'asset', id: 'a3', name: 'b.png' }],
	});
	const view = personViewBuild({ id: 'e1', time: 1, message: built.message, meta: built.meta });
	assert.deepEqual(view.assetList.map((one) => [one.name, one.url, one.place]), [['a.png', 'attachment:aa', 'over'], ['b.png', 'attachment:bb', 'line'], ['notes.pdf', 'attachment:cc', 'over']]);
});

test('a message of before (what was put with it listed alone): its pictures of the text drawn after them', async () => {
	const built = await userMessageBuild({
		text: 'compare',
		partList: [{ type: 'text', text: 'compare ' }, { type: 'image_url', image_url: { url: 'attachment:bb' }, name: 'b.png' }],
		attachList: [{ id: 'a1', kind: 'image', name: 'a.png', mime: 'image/png', size: 3, url: 'attachment:aa' }],
	});
	const view = personViewBuild({ id: 'e1', time: 1, message: built.message, meta: built.meta });
	assert.equal(view.textPartList, null);
	assert.deepEqual(view.assetList.map((one) => [one.url, one.place]), [['attachment:aa', 'over'], ['attachment:bb', 'line']]);
	// a picture of the text kept as the same file as the one with the message is still drawn
	const twice = personViewBuild({ message: { role: 'user', content: [{ type: 'image_url', image_url: { url: 'attachment:aa' } }, { type: 'image_url', image_url: { url: 'attachment:aa' } }] }, meta: { text: '', attachList: [{ id: 'a1', kind: 'image', name: 'a.png', url: 'attachment:aa' }] } });
	assert.deepEqual(twice.assetList.map((one) => one.url), ['attachment:aa', 'attachment:aa']);
});

test('a log that kept no words of a message is read from its parts', () => {
	assert.deepEqual(personViewBuild({ message: { role: 'user', content: 'hello' } }), { text: 'hello', textPartList: null, assetList: [], refList: [] });
	const view = personViewBuild({ message: { role: 'user', content: [{ type: 'text', text: 'a' }, { type: 'image_url', image_url: { url: PIXEL_A } }, { type: 'text', text: 'b' }] }, meta: {} });
	assert.equal(view.text, 'ab');
	assert.deepEqual(view.assetList.map((one) => one.url), [PIXEL_A]);
	// words kept empty are the words: a message of a picture alone
	assert.equal(personViewBuild({ message: { role: 'user', content: [{ type: 'text', text: '[context]' }] }, meta: { text: '' } }).text, '');
});

test('a message being sent is drawn from what the box handed, as it will stand', () => {
	const view = pendingViewBuild({
		text: 'see image.png', textPartList: [{ type: 'text', text: 'see ' }, { type: 'asset', id: 'l1', name: 'image.png' }],
		assetList: [{ id: 'l1', kind: 'image', name: 'image.png', url: PIXEL_A, blob: {}, place: 'line' }, { id: 'b1', kind: 'text', name: 'a.txt', text: 'alpha', place: 'over' }],
		refList: [],
	});
	assert.deepEqual(view.assetList, [{ id: 'l1', kind: 'image', name: 'image.png', url: PIXEL_A, place: 'line' }, { id: 'b1', kind: 'text', name: 'a.txt', place: 'over' }]);
	assert.equal(view.textPartList.length, 2);
});

test('the state of a tool an answer called', () => {
	assert.equal(toolStateGet({ id: 't1', isDone: true, isError: false }, null), 'done');
	assert.equal(toolStateGet({ id: 't1', isDone: true, isError: true }, null), 'failed');
	const streaming = { toolRunList: [{ id: 't1', name: 'look', state: 'running' }, { id: 't0', name: 'look', state: 'done' }] };
	assert.equal(toolStateGet({ id: 't1', isDone: false }, streaming), 'running');
	// called by the same answer, not started yet
	assert.equal(toolStateGet({ id: 't2', isDone: false }, streaming), 'waiting');
	// the turn ended before it ran
	assert.equal(toolStateGet({ id: 't2', isDone: false }, null), 'none');
});

test('what a tool that failed said went wrong', () => {
	assert.equal(toolErrorTextGet('{"error":"there is no tool named nope"}'), 'there is no tool named nope');
	assert.equal(toolErrorTextGet('{"error":"the arguments do not read as json","INVALID_JSON":"{\\"a\\""}'), 'the arguments do not read as json');
	assert.equal(toolErrorTextGet('{"error":"not run: the answer was cut"}'), 'not run: the answer was cut');
	assert.equal(toolErrorTextGet('it broke'), 'it broke');
	assert.equal(toolErrorTextGet('{"reason":"x"}'), '{"reason":"x"}');
	assert.equal(toolErrorTextGet(''), '');
});

test('the token counts of an answer, and a json text laid out', () => {
	assert.equal(usageTextGet({ prompt_tokens: 1200, completion_tokens: 34, total_tokens: 1234 }), '1,234 tokens (1,200 in, 34 out)');
	assert.equal(usageTextGet({ prompt_tokens: 10, completion_tokens: 5 }), '15 tokens (10 in, 5 out)');
	assert.equal(usageTextGet(null), '');
	assert.equal(usageTextGet({}), '');
	assert.equal(codeTextPretty('{"a":1,"b":[2]}'), '{\n  "a": 1,\n  "b": [\n    2\n  ]\n}');
	assert.equal(codeTextPretty('plain words'), 'plain words');
	assert.equal(codeTextPretty('{not json'), '{not json');
});

test('a message somebody else wrote says who', async () => {
	const built = await userMessageBuild({ text: 'hello', author: { kind: 'visitor', name: 'Ann' } });
	assert.deepEqual(personViewBuild({ message: built.message, meta: built.meta }), { text: 'hello', textPartList: null, assetList: [], refList: [], author: { kind: 'visitor', name: 'Ann' } });
});

test('an answer is tagged with the model that wrote it, and the one that answered in its place', () => {
	const labelGet = (id) => ({ 'claude/claude-opus-5-5': 'Claude Opus 5.5' })[id] ?? '';
	assert.equal(answerModelViewBuild({ meta: {} }), null, 'an answer that says no model is tagged with none');
	assert.deepEqual(answerModelViewBuild({ meta: { model: 'claude/claude-opus-5-5' }, message: { x_replay: { model: 'claude-opus-5-5' } } }, labelGet), { id: 'claude/claude-opus-5-5', label: 'Claude Opus 5.5', answeredBy: '' });
	assert.deepEqual(answerModelViewBuild({ meta: { model: 'claude/claude-opus-5-5' }, message: { x_replay: { model: 'claude-opus-4-8' } } }, labelGet).answeredBy, 'claude-opus-4-8', 'a refusal handed on says who answered');
	assert.equal(answerModelViewBuild({ meta: { model: 'mock/echo' }, message: {} }).label, 'mock/echo', 'without a name, its id');
});

test('how much of what the model reads at once a conversation fills: the last request and its answer', () => {
	const answer = (read, written, cached = 0, model = 'claude/claude-opus-5-5') => ({ message: { role: 'assistant', content: 'a' }, meta: { model, usage: { prompt_tokens: read, completion_tokens: written, total_tokens: read + written, prompt_tokens_details: { cached_tokens: cached } } } });
	const entryList = [
		{ message: { role: 'user', content: 'hi' }, meta: {} },
		answer(9800, 200),
		{ message: { role: 'tool', content: '{}' }, meta: {} },
		answer(10500, 300, 9700),
		// an answer that says no counts (a log of before): left out
		{ message: { role: 'assistant', content: 'b' }, meta: {} },
		answer(700000, 80000, 600000, 'claude/claude-haiku-5-5'),
	];
	const usage = contextUsageBuild(entryList, 1000000);
	assert.equal(usage.used, 780000);
	assert.equal(usage.firstRead, 9800);
	assert.equal(usage.lastCached, 600000);
	assert.equal(usage.requestCount, 3);
	assert.equal(usage.readTotal, 720300);
	assert.equal(usage.writtenTotal, 80500);
	assert.equal(usage.left, 220000);
	assert.equal(usage.level, 'warn');
	assert.equal(usage.model, 'claude/claude-haiku-5-5');
	assert.equal(contextUsageBuild(entryList, 800000).level, 'full');
	assert.equal(contextUsageBuild(entryList, 0).ratio, null, 'a window not known: no share');
	const empty = contextUsageBuild([], 1000000);
	assert.equal(empty.isCounted, false);
	assert.equal(empty.ratio, 0);
	assert.equal(tokenCountText(1234), '1,234');
	assert.equal(tokenCountText(118240), '118k');
	assert.equal(tokenCountText(1000000), '1M');
	assert.equal(tokenCountText(1500000), '1.5M');
	assert.equal(ratioText(0.004), '0.4%');
	assert.equal(ratioText(0.78), '78%');
});
