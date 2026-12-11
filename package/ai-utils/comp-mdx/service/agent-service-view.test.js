import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	AGENT_KEY_KEEP_SEG_LIST, AGENT_MODEL_SEARCH_COUNT_MIN, agentConnectActionGet, agentKeyKeepLabelGet, agentModelGroupListBuild, agentModelLabelGet,
	agentModelProviderCountGet,
} from './agent-service-view.js';

const MODEL_LIST = [
	{ id: 'house/swift', label: 'Swift', note: 'short answers, at once', provider: 'House', keyMode: 'operator', isDefault: true },
	{ id: 'own/deep', label: 'Deep', note: 'long reasoning', provider: 'Own key', keyMode: 'caller' },
	{ id: 'house/steady', label: 'Steady', note: 'every day', provider: 'House', keyMode: 'operator' },
	{ id: 'own/plain', label: '', note: '', provider: 'Own key', keyMode: 'caller' },
];

test('the models are listed by provider, in the order the service gives them', () => {
	const groupList = agentModelGroupListBuild(MODEL_LIST);
	assert.deepEqual(groupList.map((group) => [group.provider, group.modelList.map((model) => model.id)]), [
		['House', ['house/swift', 'house/steady']],
		['Own key', ['own/deep', 'own/plain']],
	]);
	assert.equal(agentModelProviderCountGet(MODEL_LIST), 2);
	assert.equal(agentModelProviderCountGet([MODEL_LIST[0], MODEL_LIST[2]]), 1);
	assert.equal(agentModelProviderCountGet([]), 0);
	assert.deepEqual(agentModelGroupListBuild(undefined), []);
	// what has no id is no model
	assert.deepEqual(agentModelGroupListBuild([{ label: 'x' }, null]), []);
});

test('a text typed keeps the models every word of it is found in', () => {
	const idListOf = (text) => agentModelGroupListBuild(MODEL_LIST, text).flatMap((group) => group.modelList.map((model) => model.id));
	assert.deepEqual(idListOf('deep'), ['own/deep']);
	// in its note, in its provider, in its id; any case, any order
	assert.deepEqual(idListOf('REASONING'), ['own/deep']);
	assert.deepEqual(idListOf('house'), ['house/swift', 'house/steady']);
	assert.deepEqual(idListOf('day house'), ['house/steady']);
	assert.deepEqual(idListOf('own/'), ['own/deep', 'own/plain']);
	// blanks alone are no text: every model, by provider
	assert.deepEqual(idListOf('  '), ['house/swift', 'house/steady', 'own/deep', 'own/plain']);
	assert.deepEqual(idListOf('nothing so named'), []);
	// a group left with no model is not listed
	assert.deepEqual(agentModelGroupListBuild(MODEL_LIST, 'swift').map((group) => group.provider), ['House']);
});

test('a model is called by its label, else by its id', () => {
	assert.equal(agentModelLabelGet(MODEL_LIST[0]), 'Swift');
	assert.equal(agentModelLabelGet(MODEL_LIST[3]), 'own/plain');
	assert.equal(agentModelLabelGet(undefined), '');
	assert.equal(AGENT_MODEL_SEARCH_COUNT_MIN, 8);
});

test('a service not reached offers to ask again, or to read the page anew when its module did not load', () => {
	assert.equal(agentConnectActionGet('unavailable', 'the service is at no backend a doc page declares'), 'retry');
	assert.equal(agentConnectActionGet('error', 'the service did not answer'), 'retry');
	assert.equal(agentConnectActionGet('error', 'the module did not load: Failed to fetch dynamically imported module'), 'reload');
	assert.equal(agentConnectActionGet('unavailable', 'The module did not load'), 'reload');
	// while it is reached, or being reached, nothing is offered
	assert.equal(agentConnectActionGet('connecting', ''), '');
	assert.equal(agentConnectActionGet('idle', ''), '');
	assert.equal(agentConnectActionGet('ready', 'the module did not load'), '');
});

test('where a key is kept is one of two states, each said in words', () => {
	assert.deepEqual(AGENT_KEY_KEEP_SEG_LIST.map((one) => one.value), ['tab', 'browser']);
	assert.ok(AGENT_KEY_KEEP_SEG_LIST.every((one) => one.label && one.title));
	assert.equal(agentKeyKeepLabelGet('browser'), 'This browser');
	assert.equal(agentKeyKeepLabelGet('tab'), 'This tab');
	assert.equal(agentKeyKeepLabelGet('elsewhere'), '');
});

test('a key chosen is said by where it comes from, never by itself', async () => {
	const { agentKeyResolvedTextGet, agentKeyProviderLabelGet, agentKeyGroupModelTextGet } = await import('./agent-service-view.js');
	assert.equal(agentKeyResolvedTextGet({ source: 'own', key: { label: 'work', hint: 'sk-…a1b2' }, isDefault: true }), 'default · work · sk-…a1b2');
	assert.equal(agentKeyResolvedTextGet({ source: 'group', group: { label: 'Team' }, isDefault: false }), 'Team (shared)');
	assert.equal(agentKeyResolvedTextGet({ source: 'browser', isDefault: false }, 'sk-…zz'), 'this browser · sk-…zz');
	assert.equal(agentKeyResolvedTextGet({ source: 'none', isDefault: true }), 'default · none');
	assert.equal(agentKeyProviderLabelGet([{ name: 'claude', label: 'Claude (your key)' }], 'claude'), 'Claude (your key)');
	assert.equal(agentKeyGroupModelTextGet({ modelList: ['c/a', 'c/b'] }, [{ id: 'c/a', label: 'A' }]), 'A, c/b');
});
