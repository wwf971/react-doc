import assert from 'node:assert/strict';
import test from 'node:test';
import {
	AGENT_KEY_KEEP_BROWSER, AGENT_KEY_KEEP_TAB, AgentServiceStore, agentKeyChoiceGroup, agentKeyChoiceOwn, agentKeyChoiceResolve, agentKeyHintGet,
} from './AgentServiceStore.js';

function storageMake(initial = {}) {
	const map = new Map(Object.entries(initial));
	return { getItem: (key) => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)), removeItem: (key) => map.delete(key), map };
}

const MODEL_LIST = [
	{ id: 'paid/small', label: 'Small', provider: 'paid', keyMode: 'operator', isDefault: false },
	{ id: 'own/large', label: 'Large', provider: 'own', keyMode: 'caller', isDefault: true },
];

// a service layer holding one service whose library is a harness; it records what it was asked
function serviceStoreMake({ ensure = { code: 0, data: { serviceId: 's1' } }, library, modelList = MODEL_LIST } = {}) {
	const asked = { ensureCount: 0, secretList: [], createList: [] };
	const harnessLibrary = library ?? {
		create: (option) => {
			asked.createList.push(option);
			return {
				modelList: async () => ({ code: 0, message: '', data: { data: modelList } }),
				sessionCreate: (sessionOption) => ({ sessionOption, secret: option.secretGet() }),
			};
		},
	};
	return {
		asked,
		instanceOfTemplateEnsure: async () => { asked.ensureCount += 1; return ensure; },
		handleGet: (target) => ({ target, call: async () => ({ code: 0 }), stream: async () => ({ code: 0 }), libraryLoad: async (id) => (id === 'harness' ? { code: 0, data: harnessLibrary } : { code: -3, message: `no library ${id}` }) }),
	};
}

test('connecting holds the instance, loads the harness and lists the models once', async () => {
	const serviceStore = serviceStoreMake();
	const store = new AgentServiceStore({ serviceStore, templateName: 'talk', docPage: 'page-1', storage: { tab: storageMake(), browser: storageMake() } });
	assert.equal(store.status, 'idle');
	const [first, second] = await Promise.all([store.connect(), store.connect()]);
	assert.deepEqual([first.code, second.code, serviceStore.asked.ensureCount], [0, 0, 1], 'two components asking at once connect once');
	assert.equal(store.status, 'ready');
	assert.equal(store.model, 'own/large', 'the model the service gives by default');
	assert.equal(serviceStore.asked.createList[0].docPage, 'page-1');
	assert.deepEqual(serviceStore.asked.createList[0].service.target, { templateName: 'talk' });
	await store.connect();
	assert.equal(serviceStore.asked.ensureCount, 1, 'a store that is ready asks nothing again');
});

test('a key is needed only by a model asked with a key of the caller, and says why nothing can be sent', async () => {
	const store = new AgentServiceStore({ serviceStore: serviceStoreMake(), templateName: 'talk', storage: { tab: storageMake(), browser: storageMake() } });
	assert.match(store.unreadyReason, /Reaching/);
	await store.connect();
	assert.equal(store.isKeyNeeded, true);
	assert.match(store.unreadyReason, /Large is asked with a key of your own/);
	store.modelSet('paid/small');
	assert.equal(store.isKeyNeeded, false);
	assert.equal(store.unreadyReason, '');
	store.modelSet('own/large');
	store.keySet('  sk-test-0123456789abcdef  ');
	assert.equal(store.apiKey, 'sk-test-0123456789abcdef', 'what was pasted, without the blanks around it');
	assert.equal(store.unreadyReason, '');
	assert.deepEqual(store.secretGet(), { apiKey: 'sk-test-0123456789abcdef' });
	const session = store.sessionCreate({ systemText: 'x' });
	assert.equal(session.sessionOption.modelGet(), 'own/large');
	assert.deepEqual(session.secret, { apiKey: 'sk-test-0123456789abcdef' }, 'the harness reads the key when it asks');
});

test('the key is kept where the person says, and nowhere else', () => {
	const tab = storageMake();
	const browser = storageMake();
	const store = new AgentServiceStore({ serviceStore: serviceStoreMake(), templateName: 'talk', storageKey: 'app', storage: { tab, browser } });
	store.keySet('sk-one');
	assert.deepEqual([tab.map.get('app.key'), browser.map.has('app.key')], ['sk-one', false], 'kept for the tab by default');
	store.keyKeepSet(AGENT_KEY_KEEP_BROWSER);
	assert.deepEqual([tab.map.has('app.key'), browser.map.get('app.key')], [false, 'sk-one'], 'moved, not copied');
	const again = new AgentServiceStore({ serviceStore: serviceStoreMake(), templateName: 'talk', storageKey: 'app', storage: { tab: storageMake(), browser } });
	assert.deepEqual([again.apiKey, again.keyKeep], ['sk-one', AGENT_KEY_KEEP_BROWSER], 'a page opened later finds what the browser keeps');
	again.keyKeepSet(AGENT_KEY_KEEP_TAB);
	assert.equal(browser.map.has('app.key'), false);
	again.keyForget();
	assert.deepEqual([again.apiKey, again.secretGet()], ['', undefined]);
});

test('a model chosen is remembered while the service still lists it', async () => {
	const browser = storageMake({ 'app.model': 'paid/small' });
	const store = new AgentServiceStore({ serviceStore: serviceStoreMake(), templateName: 'talk', storageKey: 'app', storage: { tab: storageMake(), browser } });
	await store.connect();
	assert.equal(store.model, 'paid/small');
	const gone = new AgentServiceStore({ serviceStore: serviceStoreMake(), templateName: 'talk', storageKey: 'app', storage: { tab: storageMake(), browser: storageMake({ 'app.model': 'old/gone' }) } });
	await gone.connect();
	assert.equal(gone.model, 'own/large');
});

test('a page that reaches no such service says so, and can ask again', async () => {
	const serviceStore = serviceStoreMake({ ensure: { code: -3, message: 'the service is at no backend a doc page declares' } });
	const store = new AgentServiceStore({ serviceStore, templateName: 'talk', storage: { tab: storageMake(), browser: storageMake() } });
	const result = await store.connect();
	assert.deepEqual([result.code, store.status, store.unreadyReason], [-3, 'unavailable', 'the service is at no backend a doc page declares']);
	assert.equal(store.sessionCreate(), null);
	await store.connect();
	assert.equal(serviceStore.asked.ensureCount, 2);
	const none = new AgentServiceStore({ templateName: 'talk', storage: { tab: storageMake(), browser: storageMake() } });
	assert.equal((await none.connect()).code, -1);
	assert.equal(none.status, 'unavailable');
});

test('a library that is no harness is refused in words', async () => {
	const store = new AgentServiceStore({ serviceStore: serviceStoreMake({ library: { version: 1 } }), templateName: 'talk', storage: { tab: storageMake(), browser: storageMake() } });
	const result = await store.connect();
	assert.equal(store.status, 'error');
	assert.match(result.message, /is no harness/);
});

test('a key is shown by its ends', () => {
	assert.equal(agentKeyHintGet(''), '');
	assert.equal(agentKeyHintGet('short'), '•••••');
	assert.equal(agentKeyHintGet('sk-ant-api03-abcdefghijklmnop'), 'sk-ant-…mnop');
	assert.equal(AGENT_KEY_KEEP_TAB, 'tab');
});

// a harness that keeps keys: what keys.list answers, and what it was asked
function keyHarnessLibraryMake(keyState) {
	return {
		create: (option) => ({
			modelList: async () => ({ code: 0, message: '', data: { data: MODEL_LIST } }),
			sessionCreate: (sessionOption) => ({ sessionOption, option }),
			keys: {
				list: async () => ({ code: 0, message: '', data: { keyList: keyState.keyList, groupList: keyState.groupList, providerList: [{ name: 'own', label: 'Own', modelList: [] }] } }),
				add: async (input) => {
					keyState.addList.push(input);
					const key = { keyId: `k${keyState.keyList.length + 1}`, label: input.label, provider: input.provider, hint: 'sk-…zzzz', isDefault: input.isDefault || !keyState.keyList.some((one) => one.provider === input.provider) };
					keyState.keyList = [...keyState.keyList.map((one) => (key.isDefault && one.provider === key.provider ? { ...one, isDefault: false } : one)), key];
					return { code: 0, message: '', data: key };
				},
				update: async (keyId, patch) => {
					keyState.keyList = keyState.keyList.map((one) => (one.keyId === keyId ? { ...one, ...patch } : patch.isDefault ? { ...one, isDefault: false } : one));
					return { code: 0, message: '', data: keyState.keyList.find((one) => one.keyId === keyId) };
				},
				remove: async (keyId) => {
					keyState.keyList = keyState.keyList.filter((one) => one.keyId !== keyId);
					return { code: 0, message: '', data: { keyId } };
				},
			},
		}),
	};
}

test('with keys kept at the service, the choice is the default, and the default is said', async () => {
	const keyState = { keyList: [{ keyId: 'k1', label: 'work', provider: 'own', hint: 'sk-…a1b2', isDefault: true }], groupList: [{ groupId: 'g1', label: 'Team', providerList: ['own'], modelList: ['own/large'] }], addList: [] };
	const tab = storageMake();
	const store = new AgentServiceStore({ serviceStore: serviceStoreMake({ library: keyHarnessLibraryMake(keyState) }), templateName: 'talk', storageKey: 'app', storage: { tab, browser: storageMake() } });
	await store.connect();
	assert.equal(store.isKeyListOffered, true);
	assert.equal(store.keyListStatus, 'ready', 'the keys are read as the service is reached');
	assert.equal(store.keyChoice, 'default');
	assert.deepEqual([store.keyResolved.source, store.keyResolved.key?.keyId, store.keyResolved.isDefault], ['own', 'k1', true], 'the default is the key marked default for the provider');
	assert.deepEqual(store.keyChoiceGet(), { source: 'default' });
	assert.equal(store.unreadyReason, '');
	const session = store.sessionCreate({});
	assert.equal(session.sessionOption.keyChoiceGet, store.keyChoiceGet, 'the session asks with the choice of the page');
	// a key of the browser is held, but not chosen: it goes with no call
	store.apiKey = 'sk-browser-0123456789';
	assert.equal(store.secretGet(), undefined);
	store.keyChoiceSet(agentKeyChoiceGroup('g1'));
	assert.deepEqual(store.keyChoiceGet(), { source: 'group', groupId: 'g1' });
	assert.equal(tab.map.get('app.keyChoice'), 'group:g1', 'the choice is kept for the tab');
	store.modelSet('paid/small');
	assert.equal(store.isKeyNeeded, false, 'a model asked as the service itself needs no key, whatever is chosen');
});

test('a choice that gives no key for the model says why; the default falls back to a group', async () => {
	const keyState = { keyList: [{ keyId: 'k1', label: 'other', provider: 'elsewhere', hint: '', isDefault: true }], groupList: [], addList: [] };
	const store = new AgentServiceStore({ serviceStore: serviceStoreMake({ library: keyHarnessLibraryMake(keyState) }), templateName: 'talk', storage: { tab: storageMake(), browser: storageMake() } });
	await store.connect();
	assert.match(store.unreadyReason, /you keep no key for it at the service and no key group gives one/);
	store.keyChoiceSet(agentKeyChoiceOwn('k1'));
	assert.match(store.unreadyReason, /not one of yours for Large/, 'a key of another provider gives none for this model');
	assert.equal(agentKeyChoiceResolve({ choice: 'default', provider: 'own', groupList: [{ groupId: 'g2', providerList: ['own'] }] }).group.groupId, 'g2');
	assert.equal(agentKeyChoiceResolve({ choice: 'browser', provider: 'own', apiKey: '' }).source, 'none');
});

test('keys are added, made default and removed through the harness, and the list read again', async () => {
	const keyState = { keyList: [], groupList: [], addList: [] };
	const store = new AgentServiceStore({ serviceStore: serviceStoreMake({ library: keyHarnessLibraryMake(keyState) }), templateName: 'talk', storage: { tab: storageMake(), browser: storageMake() } });
	await store.connect();
	const added = await store.keyAdd({ label: ' home ', provider: 'own', apiKey: ' sk-home-0123456789 ' });
	assert.equal(added.code, 0);
	assert.deepEqual(keyState.addList[0], { label: 'home', provider: 'own', apiKey: 'sk-home-0123456789', isDefault: false }, 'what was typed, without the blanks around it');
	assert.equal(store.keyList.length, 1);
	assert.equal(JSON.stringify(store).includes('sk-home'), false, 'the store keeps no key it sent');
	assert.equal(store.unreadyReason, '', 'the first key for a provider is its default');
	await store.keyAdd({ label: 'work', provider: 'own', apiKey: 'sk-work-0123456789' });
	await store.keyDefaultSet('k2');
	assert.equal(store.keyResolved.key.keyId, 'k2');
	store.keyChoiceSet(agentKeyChoiceOwn('k2'));
	await store.keyRemove('k2');
	assert.deepEqual([store.keyList.length, store.keyChoice], [1, 'default'], 'a tab that chose the key removed goes back to the default');
});

test('a key pasted is chosen; a page found with a key of its browser keeps asking with it', () => {
	const browser = storageMake({ 'app.key': 'sk-kept' });
	const store = new AgentServiceStore({ serviceStore: serviceStoreMake(), templateName: 'talk', storageKey: 'app', storage: { tab: storageMake(), browser } });
	assert.equal(store.keyChoice, 'browser');
	store.keyChoiceSet('default');
	store.keySet('sk-new');
	assert.equal(store.keyChoice, 'browser');
	store.keyForget();
	assert.equal(store.keyChoice, 'default');
});
