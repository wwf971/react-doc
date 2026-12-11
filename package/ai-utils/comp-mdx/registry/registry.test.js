import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryListBranchGet } from '../agent/agent-message.js';
import { registryAnswerBuild, registryAtCall, registryContextTextBuild, registryItemGet, registryMarkRead, registryPlaceOf, registryRead } from './registry.js';

// The registry of a conversation, read from its log (registry.js): a registration is a call of the
// register tool of a kind that its answer took.

const KIND = {
	kind: 'component',
	registerToolName: 'componentRegister',
	entryRead: (args) => (typeof args?.name === 'string' && typeof args.code === 'string' ? { name: args.name, code: args.code, description: args.description ?? '' } : null),
	lineGet: (item) => `component <${item.name}>: ${item.value.description}`,
};
const KIND_LIST = [KIND];

let idCount = 0;
const entry = (message, meta = {}) => {
	idCount += 1;
	return { id: `e${idCount}`, time: idCount, message, meta };
};
const person = (text) => entry({ role: 'user', content: text });
// an answer of the model calling tools: [[callId, toolName, args]]
const calling = (callList) => entry({ role: 'assistant', content: null, tool_calls: callList.map(([id, name, args]) => ({ id, type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } })) });
const answered = (callId, value, meta = {}) => entry({ role: 'tool', tool_call_id: callId, content: typeof value === 'string' ? value : JSON.stringify(value) }, meta);
const registered = (callId, name, more = {}) => answered(callId, registryAnswerBuild({ kind: 'component', name }, more));

function logBuild() {
	idCount = 0;
	return [
		person('draw two badges'),
		calling([['c1', 'componentRegister', { name: 'Badge', code: 'v1', description: 'a pill' }], ['c2', 'componentDraw', { code: '<Badge />' }]]),
		registered('c1', 'Badge'),
		answered('c2', { drawn: true }),
		entry({ role: 'assistant', content: 'drawn' }),
		person('make it round'),
		calling([['c3', 'componentRegister', { name: 'Badge', code: 'v2', description: 'a round pill' }], ['c4', 'componentRegister', { name: 'Card', code: 'card', description: 'a card' }]]),
		registered('c3', 'Badge', { replaced: true }),
		registered('c4', 'Card'),
		calling([['c5', 'componentDraw', { code: '<Card><Badge /></Card>' }]]),
		answered('c5', { drawn: true }),
	];
}

test('the mark of a register tool: its answer, read back', () => {
	assert.deepEqual(registryAnswerBuild({ kind: 'component', name: 'Badge' }, { replaced: false }), { registered: { kind: 'component', name: 'Badge' }, replaced: false });
	assert.deepEqual(registryMarkRead(JSON.stringify(registryAnswerBuild({ kind: 'component', name: 'Badge' }))), { kind: 'component', name: 'Badge' });
	// parts of a tool message: its words read
	assert.deepEqual(registryMarkRead([{ type: 'text', text: '{"registered":{"kind":"component","name":"X"}}' }]), { kind: 'component', name: 'X' });
	assert.equal(registryMarkRead('{"error":"no"}'), null);
	assert.equal(registryMarkRead('not json'), null);
	assert.equal(registryMarkRead('{"registered":{"kind":"","name":"X"}}'), null);
});

test('in the order of the log; a name registered again stands for the new thing', () => {
	const log = logBuild();
	const registry = registryRead(log, { kindList: KIND_LIST });
	assert.deepEqual(registry.registrationList.map((one) => `${one.name}:${one.value.code}`), ['Badge:v1', 'Badge:v2', 'Card:card']);
	// each name once, in the order first registered, as last registered
	assert.deepEqual(registry.itemList.map((one) => `${one.name}:${one.value.code}`), ['Badge:v2', 'Card:card']);
	assert.equal(registryItemGet(registry, 'component', 'Badge').callId, 'c3');
	assert.equal(registryItemGet(registry, 'component', 'Nothing'), null);
});

test('a call reads the registry as it was at its place: what is registered later changes nothing before', () => {
	const log = logBuild();
	assert.equal(registryPlaceOf(log, 'c2'), 3);
	// the first drawing: Badge as first registered, no Card
	const atFirst = registryAtCall(log, 'c2', { kindList: KIND_LIST });
	assert.deepEqual(atFirst.itemList.map((one) => `${one.name}:${one.value.code}`), ['Badge:v1']);
	// the second: the new Badge, and Card
	const atSecond = registryAtCall(log, 'c5', { kindList: KIND_LIST });
	assert.deepEqual(atSecond.itemList.map((one) => `${one.name}:${one.value.code}`), ['Badge:v2', 'Card:card']);
	// a call not answered yet reads all that is there
	assert.equal(registryPlaceOf(log, 'c9'), log.length);
	// the registration of the same message before it counts (the tools of a message run in their order)
	assert.equal(registryAtCall(log, 'c4', { kindList: KIND_LIST }).itemList.find((one) => one.name === 'Badge').value.code, 'v2');
});

test('a registration refused, declined, unanswered, of another tool or of no kind known, counts not', () => {
	idCount = 100;
	const log = [
		person('x'),
		calling([
			['r1', 'componentRegister', { name: 'Refused', code: 'x', description: '' }],
			['r2', 'componentRegister', { name: 'Declined', code: 'x', description: '' }],
			['r3', 'componentRegister', { name: 'Open', code: 'x', description: '' }],
			['r4', 'componentDraw', { name: 'Other', code: 'x' }],
			['r5', 'componentRegister', { name: 'Gadget', code: 'x', description: '' }],
			['r6', 'componentRegister', '{ not json'],
			['r7', 'componentRegister', { name: 'Named', code: 'x', description: '' }],
			['r8', 'componentRegister', { name: 'Kept', code: 'x', description: '' }],
		]),
		answered('r1', { error: 'it does not draw' }, { isError: true }),
		// an answer that says it took the thing, yet the call was declined
		registered('r2', 'Declined', {}),
		registered('r4', 'Other'),
		answered('r5', registryAnswerBuild({ kind: 'gadget', name: 'Gadget' })),
		registered('r6', 'Broken'),
		// the mark names another name than the call was asked with
		registered('r7', 'Renamed'),
		registered('r8', 'Kept'),
	];
	log[3].meta = { isDeclined: true };
	const registry = registryRead(log, { kindList: KIND_LIST });
	assert.deepEqual(registry.registrationList.map((one) => one.name), ['Kept']);
	// a kind the registry is not told of registers nothing
	assert.deepEqual(registryRead(log, { kindList: [] }).registrationList, []);
});

test('a branch has what was registered before the place it goes on from; a chat removed, nothing', () => {
	const log = logBuild();
	// a branch from the answer of the first message: its log up to there, its tool answers with it
	const branch = entryListBranchGet(log, log[1].id);
	assert.equal(branch.length, 4);
	assert.deepEqual(registryRead(branch, { kindList: KIND_LIST }).itemList.map((one) => `${one.name}:${one.value.code}`), ['Badge:v1']);
	// a branch from before the call: nothing registered
	assert.deepEqual(registryRead(entryListBranchGet(log, log[1].id, { isEntryKept: false }), { kindList: KIND_LIST }).itemList, []);
	assert.deepEqual(registryRead([], { kindList: KIND_LIST }).itemList, []);
	assert.deepEqual(registryRead(undefined, { kindList: KIND_LIST }).itemList, []);
});

test('the line the model is told: what is registered, by the kind', () => {
	const registry = registryRead(logBuild(), { kindList: KIND_LIST });
	assert.equal(registryContextTextBuild(registry, { kindList: KIND_LIST }), [
		'Registered in this conversation (use them by name; registryList gives the code of one):',
		'- component <Badge>: a round pill',
		'- component <Card>: a card',
	].join('\n'));
	assert.equal(registryContextTextBuild(registryRead([], { kindList: KIND_LIST }), { kindList: KIND_LIST }), '');
});
