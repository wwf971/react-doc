import assert from 'node:assert/strict';
import { test } from 'node:test';
import { remoteApiCreate, remoteRouteMapBuild, timeZoneTextGet } from './RemoteApi.js';

// a service standing in for fetch: it notes what it was asked and answers what the test says
function serviceFake(answerOf) {
	const callList = [];
	const fetchFn = async (url, init) => {
		callList.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
		const answer = answerOf(new URL(url), init);
		return { status: answer.status ?? 200, json: async () => { if (answer.isNotJson) throw new Error('no json'); return answer.body; } };
	};
	return { callList, fetchFn };
}

const STATUS = { code: 0, data: { service: 'react-doc-any', clientInstanceHeader: 'X-Client-Instance-Id', auth: { kind: 'cognito' } } };

test('the zone of a request is the hours of the browser', () => {
	assert.match(timeZoneTextGet(), /^[+-]\d{2}$/);
});

test('a read sends the credential, the client instance where the status names it, and its zone', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: { list: [] } } }));
	const api = remoteApiCreate({
		url: 'https://service.example.com/', fetchFn: service.fetchFn,
		credentialGet: async () => ({ code: 0, message: '', data: { token: 'token-1' } }),
		clientInstanceIdGet: () => 'instance0001',
	});
	const result = await api.get('/overview')({ empty: '', none: undefined, id: 'a1' });
	assert.deepEqual(result, { code: 0, message: '', data: { list: [] } });
	const call = service.callList.find((one) => one.url.includes('/overview'));
	assert.equal(call.headers.Authorization, 'Bearer token-1');
	assert.equal(call.headers['X-Client-Instance-Id'], 'instance0001');
	assert.match(call.url, /^https:\/\/service\.example\.com\/overview\?id=a1&timeZone=/);
	// the status is asked once, without a credential
	assert.equal(service.callList.filter((one) => one.url.endsWith('/status')).length, 1);
	assert.equal(service.callList.find((one) => one.url.endsWith('/status')).headers.Authorization, undefined);
});

test('a write is a json body; a refusal of the service comes back as it is', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { status: 409, body: { code: -2, message: 'not now', data: { reason: 'busy' } } }));
	const api = remoteApiCreate({ url: 'https://service.example.com', fetchFn: service.fetchFn, credentialGet: async () => ({ code: 0, data: { token: 't' } }) });
	const result = await api.post('/thing/add')({ name: 'a' });
	assert.deepEqual(result, { code: -2, message: 'not now', data: { reason: 'busy' } });
	const call = service.callList.find((one) => one.url.endsWith('/thing/add'));
	assert.equal(call.method, 'POST');
	assert.equal(call.body.name, 'a');
	assert.match(call.body.timeZone, /^[+-]\d{2}$/);
});

test('nobody signed in: the answer of the auth layer, and nothing is sent', async () => {
	const service = serviceFake(() => ({ body: STATUS }));
	const api = remoteApiCreate({ url: 'https://service.example.com', fetchFn: service.fetchFn, credentialGet: async () => ({ code: -7, message: 'not signed in' }) });
	assert.deepEqual(await api.get('/overview')(), { code: -7, message: 'not signed in', data: null });
	// only what the service is was asked (it decides whether a credential is needed at all)
	assert.deepEqual(service.callList.map((one) => new URL(one.url).pathname), ['/status']);
});

test('a service that signs nobody in is asked without a credential, whoever the page could sign in', async () => {
	const statusNone = { code: 0, data: { service: 'react-doc-any', auth: { kind: 'none' } } };
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: statusNone } : { body: { code: 0, data: {} } }));
	let askedCount = 0;
	const api = remoteApiCreate({
		url: 'http://127.0.0.1:45198', fetchFn: service.fetchFn,
		credentialGet: async () => { askedCount += 1; return { code: -7, message: 'not signed in' }; },
	});
	assert.equal((await api.get('/overview')()).code, 0);
	assert.equal(askedCount, 0);
	assert.equal(service.callList.find((one) => one.url.includes('/overview')).headers.Authorization, undefined);
});

test('what a platform answers itself is read by its http status, in the words of the service', async () => {
	for (const [status, code] of [[401, -7], [403, -8], [429, -10], [413, -10], [503, -1]]) {
		const service = serviceFake(() => ({ status, body: { message: 'Unauthorized' } }));
		const api = remoteApiCreate({ url: 'https://service.example.com', fetchFn: service.fetchFn, word: 'vault service' });
		const result = await api.get('/overview')();
		assert.equal(result.code, code, `http ${status}`);
		assert.match(result.message, /vault service/);
	}
	const service = serviceFake(() => ({ isNotJson: true, status: 502 }));
	assert.equal((await remoteApiCreate({ url: 'https://service.example.com', fetchFn: service.fetchFn }).get('/overview')()).code, -1);
});

test('a service that is not reached says so', async () => {
	const api = remoteApiCreate({ url: 'https://service.example.com', fetchFn: async () => { throw new Error('offline'); } });
	const result = await api.statusGet();
	assert.equal(result.code, -9);
	assert.match(result.message, /offline/);
});

test('the routes of a contract are calls over the client', async () => {
	const service = serviceFake((url) => ({ body: { code: 0, data: { path: url.pathname } } }));
	const core = remoteApiCreate({ url: 'https://service.example.com', fetchFn: service.fetchFn });
	const api = remoteRouteMapBuild(core, { thingList: 'GET /thing/list', thingAdd: 'POST /thing/add' });
	assert.equal((await api.thingList()).data.path, '/thing/list');
	assert.equal((await api.thingAdd({})).data.path, '/thing/add');
	assert.deepEqual(service.callList.map((one) => one.method), ['GET', 'POST']);
});
