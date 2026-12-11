import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AgentServiceStore } from '../service/AgentServiceStore.js';
import { agentConnectActionGet, agentModelGroupListBuild } from '../service/agent-service-view.js';
import { DEMO_SERVICE_MODEL_LIST, DEMO_SERVICE_TEMPLATE_NAME, demoServiceStoreCreate } from './demo-service.js';

function storageMake() {
	const map = new Map();
	return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key) };
}

// the store of a service over the scripted service layer, without its waits
function storeMake(mode) {
	return new AgentServiceStore({
		serviceStore: demoServiceStoreCreate({ mode, delay: 0, modelDelay: 0 }),
		templateName: DEMO_SERVICE_TEMPLATE_NAME,
		storage: { tab: storageMake(), browser: storageMake() },
	});
}

test('the scripted service lists models of two providers, of both ways of paying', async () => {
	const store = storeMake('reached');
	assert.equal((await store.connect()).code, 0);
	assert.equal(store.status, 'ready');
	assert.deepEqual(store.modelList, DEMO_SERVICE_MODEL_LIST);
	assert.deepEqual(agentModelGroupListBuild(store.modelList).map((group) => [group.provider, group.modelList.length]), [['House', 5], ['Own key', 4]]);
	assert.deepEqual([...new Set(store.modelList.map((model) => model.keyMode))], ['operator', 'caller']);
	// the model it gives by default needs no key: a message can be sent at once
	assert.equal(store.model, 'house/swift');
	assert.equal(store.unreadyReason, '');
});

test('a session of its harness is answered by the model chosen, with the key where one is needed', async () => {
	const store = storeMake('reached');
	await store.connect();
	const session = store.sessionCreate();
	assert.equal((await session.send('hello')).code, 0);
	assert.equal(session.entryList[1].meta.model, 'house/swift');
	// another model chosen: the same session asks it next
	store.modelSet('own/deep');
	// the default: the key group opened to the reader gives it
	assert.equal(store.unreadyReason, '');
	assert.equal((await session.send('by the group')).code, 0);
	assert.deepEqual([session.entryList.at(-1).meta.model, session.entryList.at(-1).meta.keyLabel], ['own/deep', 'Team']);
	store.keyChoiceSet('browser');
	assert.match(store.unreadyReason, /Deep, own key is asked with a key of your own: paste one into this browser first/);
	const refused = await session.send('hello again');
	assert.equal(refused.code, -1);
	assert.match(refused.message, /none came with the request/);
	store.keySet('sk-demonstration-0123456789');
	assert.equal(store.unreadyReason, '');
	assert.equal((await session.send('and now')).code, 0);
	assert.equal(session.entryList[session.entryList.length - 1].meta.model, 'own/deep');
	// a key kept at the service, made the default
	assert.equal((await store.keyAdd({ label: 'work', provider: 'Own key', apiKey: 'sk-work-0123456789' })).code, 0);
	store.keyChoiceSet('default');
	assert.equal((await session.send('with my key')).code, 0);
	assert.equal(session.entryList.at(-1).meta.keyLabel, 'work');
});

test('down at first: the service is not reached, then is when it is asked again', async () => {
	const store = storeMake('down');
	assert.equal((await store.connect()).code, -3);
	assert.equal(store.status, 'unavailable');
	assert.equal(agentConnectActionGet(store.status, store.message), 'retry');
	assert.equal(store.sessionCreate(), null);
	assert.equal((await store.connect()).code, 0);
	assert.equal(store.status, 'ready');
});

test('a module that does not load offers the page read anew, not another try', async () => {
	const store = storeMake('module');
	assert.equal((await store.connect()).code, -1);
	assert.equal(store.status, 'error');
	assert.equal(agentConnectActionGet(store.status, store.message), 'reload');
});
