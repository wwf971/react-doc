import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publicCall, serviceApiCreate, serviceCall } from './ServiceApi.js';

// a subsystem standing in for fetch: it notes what it was asked and answers what the test says
function subsystemFake(answerOf) {
	const callList = [];
	const fetchFn = async (url, init) => {
		callList.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
		const answer = answerOf(new URL(url), init);
		return { status: answer.status ?? 200, json: async () => { if (answer.isNotJson) throw new Error('no json'); return answer.body; } };
	};
	return { callList, fetchFn };
}

const STATUS = { code: 0, data: { service: 'react-doc-service', clientInstanceHeader: 'X-Client-Instance-Id', auth: { kind: 'cognito' } } };

test('a read of the registry sends the credential, the client instance and the zone', async () => {
	const subsystem = subsystemFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: { templateList: [], instanceList: [] } } }));
	const api = serviceApiCreate({
		url: 'https://subsystem.example.com/', fetchFn: subsystem.fetchFn,
		credentialGet: async () => ({ code: 0, message: '', data: { token: 'token-1' } }),
		clientInstanceIdGet: () => 'instance0001',
	});
	const result = await api.overviewGet();
	assert.deepEqual(result, { code: 0, message: '', data: { templateList: [], instanceList: [] } });
	const call = subsystem.callList.find((one) => one.url.includes('/overview'));
	assert.equal(call.headers.Authorization, 'Bearer token-1');
	assert.equal(call.headers['X-Client-Instance-Id'], 'instance0001');
	assert.match(call.url, /^https:\/\/subsystem\.example\.com\/overview\?timeZone=/);
});

test('a target of a resolve is the query of the route', async () => {
	const subsystem = subsystemFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: { instance: { serviceId: 's1' } } } }));
	const api = serviceApiCreate({ url: 'https://subsystem.example.com', fetchFn: subsystem.fetchFn, credentialGet: async () => ({ code: 0, data: { token: 't' } }) });
	await api.instanceResolve({ templateName: 'livestream' });
	const call = subsystem.callList.find((one) => one.url.includes('/instance/resolve'));
	assert.equal(new URL(call.url).searchParams.get('templateName'), 'livestream');
	assert.equal(call.method, 'GET');
});

test('a call of an api names its target, and what the api refused comes back as it is', async () => {
	const subsystem = subsystemFake((url) => (url.pathname === '/status' ? { body: STATUS } : { status: 409, body: { code: -2, message: 'the channel is on air already', data: { reason: 'onAir' } } }));
	const api = serviceApiCreate({ url: 'https://subsystem.example.com', fetchFn: subsystem.fetchFn, credentialGet: async () => ({ code: 0, data: { token: 't' } }) });
	const result = await serviceCall(api, { serviceId: 's1' }, 'sessionStart', { durationMinute: 90 });
	assert.deepEqual(result, { code: -2, message: 'the channel is on air already', data: { reason: 'onAir' } });
	const call = subsystem.callList.find((one) => one.url.endsWith('/api/call'));
	assert.equal(call.method, 'POST');
	assert.deepEqual(call.body.target, { serviceId: 's1' });
	assert.equal(call.body.api, 'sessionStart');
	assert.deepEqual(call.body.params, { durationMinute: 90 });
	assert.match(call.body.timeZone, /^[+-]\d{2}$/);
});

test('a call without parameters sends an empty mapping', async () => {
	const subsystem = subsystemFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: {} } }));
	const api = serviceApiCreate({ url: 'https://subsystem.example.com', fetchFn: subsystem.fetchFn, credentialGet: async () => ({ code: 0, data: { token: 't' } }) });
	await serviceCall(api, { templateName: 'livestream' }, 'channelGet');
	assert.deepEqual(subsystem.callList.find((one) => one.url.endsWith('/api/call')).body.params, {});
});

test('nobody signed in: the call is not sent, and says so', async () => {
	const subsystem = subsystemFake(() => ({ body: STATUS }));
	const api = serviceApiCreate({ url: 'https://subsystem.example.com', fetchFn: subsystem.fetchFn, credentialGet: async () => ({ code: -7, message: 'sign in', data: null }) });
	const result = await api.instanceCreate({ templateName: 'livestream' });
	assert.equal(result.code, -7);
	assert.equal(subsystem.callList.filter((one) => one.url.endsWith('/instance/create')).length, 0);
});

test('an api answered to anybody is asked without a credential and without the status', async () => {
	const subsystem = subsystemFake(() => ({ body: { code: 0, data: { state: 'live' } } }));
	const result = await publicCall('https://subsystem.example.com/', 's1', 'watchEnter', { linkId: 'l1' }, { fetchFn: subsystem.fetchFn });
	assert.deepEqual(result, { code: 0, message: '', data: { state: 'live' } });
	assert.equal(subsystem.callList.length, 1);
	const call = subsystem.callList[0];
	assert.equal(call.url, 'https://subsystem.example.com/public/api/call');
	assert.equal(call.headers.Authorization, undefined);
	assert.deepEqual(call.body, { serviceId: 's1', api: 'watchEnter', params: { linkId: 'l1' } });
});

test('what a platform answers before the subsystem runs is turned into the one shape', async () => {
	const throttled = subsystemFake(() => ({ status: 429, isNotJson: true }));
	assert.equal((await publicCall('https://subsystem.example.com', 's1', 'watchEnter', {}, { fetchFn: throttled.fetchFn })).code, -10);
	const down = await publicCall('https://subsystem.example.com', 's1', 'watchEnter', {}, { fetchFn: async () => { throw new Error('offline'); } });
	assert.equal(down.code, -9);
	assert.match(down.message, /offline/);
});
