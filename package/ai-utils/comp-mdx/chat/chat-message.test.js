import assert from 'node:assert/strict';
import { test } from 'node:test';
import { userMessageBuild } from '../agent/AgentSession.js';
import { answerModelViewBuild, codeTextPretty, personViewBuild, toolErrorTextGet, toolStateGet, usageTextGet } from './chat-message.js';

const PIXEL_A = 'data:image/png;base64,AAAA';
const PIXEL_B = 'data:image/png;base64,BBBB';

test('the message of a person is drawn from what they typed, not from what the model reads', async () => {
	const built = await userMessageBuild({
		text: 'look at image.png with Getting started',
		partList: [{ type: 'text', text: 'look at ' }, { type: 'image_url', image_url: { url: PIXEL_B } }, { type: 'text', text: ' with Getting started' }],
		attachList: [
			{ id: 'b1', kind: 'image', name: 'photo.png', mime: 'image/png', size: 3, url: PIXEL_A },
			{ id: 'b2', kind: 'text', name: 'a.txt', mime: 'text/plain', size: 5, text: 'alpha' },
		],
		refList: [{ kind: 'doc', id: 'doc-1', label: 'Getting started' }],
	}, async () => ({ code: 0, data: { text: 'the words of the document' } }), '[the reader is on the home page]');
	const view = personViewBuild({ id: 'e1', time: 1, message: built.message, meta: built.meta });
	// neither what was true then nor what the reference resolved to was typed
	assert.equal(view.text, 'look at image.png with Getting started');
	// the picture over the box is its chip's, the picture of the line the line's
	assert.deepEqual(view.attachList, [
		{ id: 'b1', kind: 'image', name: 'photo.png', mime: 'image/png', size: 3, url: PIXEL_A },
		{ id: 'b2', kind: 'text', name: 'a.txt', mime: 'text/plain', size: 5 },
	]);
	assert.deepEqual(view.imageList, [PIXEL_B]);
	assert.deepEqual(view.refList, [{ kind: 'doc', id: 'doc-1', label: 'Getting started', isResolved: true }]);
});

test('a message whose pictures and files were kept as files: each chip and picture names its file', async () => {
	const built = await userMessageBuild({
		text: 'compare',
		partList: [{ type: 'text', text: 'compare ' }, { type: 'image_url', image_url: { url: 'attachment:bb' }, name: 'b.png' }],
		attachList: [
			{ id: 'a1', kind: 'image', name: 'a.png', mime: 'image/png', size: 3, url: 'attachment:aa' },
			{ id: 'a2', kind: 'file', name: 'notes.pdf', mime: 'application/pdf', size: 9, url: 'attachment:cc' },
		],
	});
	const view = personViewBuild({ id: 'e1', time: 1, message: built.message, meta: built.meta });
	assert.deepEqual(view.attachList.map((one) => [one.name, one.url]), [['a.png', 'attachment:aa'], ['notes.pdf', 'attachment:cc']]);
	// the picture over the box is its chip's, the picture of the line the line's, whatever their order
	assert.deepEqual(view.imageList, ['attachment:bb']);
	// a picture of the line kept as the same file as the one over the box is still drawn in the line
	const twice = personViewBuild({ message: { role: 'user', content: [{ type: 'image_url', image_url: { url: 'attachment:aa' } }, { type: 'image_url', image_url: { url: 'attachment:aa' } }] }, meta: { text: '', attachList: [{ id: 'a1', kind: 'image', name: 'a.png', url: 'attachment:aa' }] } });
	assert.deepEqual(twice.imageList, ['attachment:aa']);
});

test('a log that kept no words of a message is read from its parts', () => {
	assert.deepEqual(personViewBuild({ message: { role: 'user', content: 'hello' } }), { text: 'hello', imageList: [], attachList: [], refList: [] });
	const view = personViewBuild({ message: { role: 'user', content: [{ type: 'text', text: 'a' }, { type: 'image_url', image_url: { url: PIXEL_A } }, { type: 'text', text: 'b' }] }, meta: {} });
	assert.equal(view.text, 'ab');
	assert.deepEqual(view.imageList, [PIXEL_A]);
	// words kept empty are the words: a message of a picture alone
	assert.equal(personViewBuild({ message: { role: 'user', content: [{ type: 'text', text: '[context]' }] }, meta: { text: '' } }).text, '');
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
	assert.deepEqual(personViewBuild({ message: built.message, meta: built.meta }), { text: 'hello', imageList: [], attachList: [], refList: [], author: { kind: 'visitor', name: 'Ann' } });
});

test('an answer is tagged with the model that wrote it, and the one that answered in its place', () => {
	const labelGet = (id) => ({ 'claude/claude-opus-5-5': 'Claude Opus 5.5' })[id] ?? '';
	assert.equal(answerModelViewBuild({ meta: {} }), null, 'an answer that says no model is tagged with none');
	assert.deepEqual(answerModelViewBuild({ meta: { model: 'claude/claude-opus-5-5' }, message: { x_replay: { model: 'claude-opus-5-5' } } }, labelGet), { id: 'claude/claude-opus-5-5', label: 'Claude Opus 5.5', answeredBy: '' });
	assert.deepEqual(answerModelViewBuild({ meta: { model: 'claude/claude-opus-5-5' }, message: { x_replay: { model: 'claude-opus-4-8' } } }, labelGet).answeredBy, 'claude-opus-4-8', 'a refusal handed on says who answered');
	assert.equal(answerModelViewBuild({ meta: { model: 'mock/echo' }, message: {} }).label, 'mock/echo', 'without a name, its id');
});
