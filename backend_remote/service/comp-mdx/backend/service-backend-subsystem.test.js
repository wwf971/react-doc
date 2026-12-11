import assert from 'node:assert/strict';
import { test } from 'node:test';
import { serviceBackendSubsystem } from './service-backend-subsystem.js';

// a subsystem standing in for fetch: answers by path, and notes what it was asked
function subsystemFake(answerByPath) {
	const callList = [];
	const fetchFn = async (url, init) => {
		const parsed = new URL(url);
		callList.push({ path: parsed.pathname, query: Object.fromEntries(parsed.searchParams), method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
		const answer = answerByPath[parsed.pathname] ?? { status: 404, body: { code: -3, message: `no such route: ${parsed.pathname}` } };
		return { status: answer.status ?? 200, json: async () => answer.body };
	};
	return { callList, fetchFn };
}

const STATUS = { body: { code: 0, data: { service: 'react-doc-service', auth: { kind: 'cognito' }, clientInstanceHeader: 'X-Client-Instance-Id' } } };
const INSTANCE = { serviceId: 's1', name: 'Livestream', status: 'ready' };
const BACKEND = { id: 'cloud', type: 'remote-service.subsystem', label: 'Cloud', config: { url: 'https://subsystem.example.com' }, auth: { provider: 'frontend:a1' } };
const credentialGet = async () => ({ code: 0, message: '', data: { token: 'token-1' } });

test('the config of a backend names the subsystem by an http(s) address', () => {
	assert.equal(serviceBackendSubsystem.configProblemGet({ url: 'https://subsystem.example.com' }), '');
	assert.equal(serviceBackendSubsystem.configProblemGet({ url: 'http://127.0.0.1:45207' }), '');
	assert.match(serviceBackendSubsystem.configProblemGet({}), /config\.url/);
	assert.match(serviceBackendSubsystem.configProblemGet({ url: 'nowhere' }), /no address/);
	assert.match(serviceBackendSubsystem.configProblemGet({ url: 'ftp://subsystem.example.com' }), /http\(s\)/);
	assert.match(serviceBackendSubsystem.configProblemGet(undefined), /config\.url/);
});

test('the registry is one answer, asked with the credential of the backend', async () => {
	const registry = { account: { userId: 'u1' }, templateList: [{ templateId: 't1', name: 'livestream' }], instanceList: [INSTANCE], infraList: [], status: {} };
	const subsystem = subsystemFake({ '/status': STATUS, '/registry': { body: { code: 0, data: registry } } });
	const client = serviceBackendSubsystem.clientCreate({ backend: BACKEND, credentialGet, clientInstanceIdGet: () => 'instance0001', fetchFn: subsystem.fetchFn });
	assert.deepEqual((await client.registryGet()).data, registry);
	const call = subsystem.callList.find((one) => one.path === '/registry');
	assert.equal(call.headers.Authorization, 'Bearer token-1');
	assert.equal(call.headers['X-Client-Instance-Id'], 'instance0001');
	assert.equal((await client.statusGet()).data.service, 'react-doc-service');
});

test('an instance is answered as the instance itself, as the backend of a desk answers it', async () => {
	const subsystem = subsystemFake({
		'/status': STATUS,
		'/instance/create': { body: { code: 0, data: { instance: INSTANCE } } },
		'/instance/update': { body: { code: 0, data: { instance: { ...INSTANCE, name: 'Studio' } } } },
		'/instance/enable': { body: { code: 0, data: { instance: { ...INSTANCE, status: 'disabled' } } } },
		'/instance/resolve': { body: { code: 0, data: { instance: INSTANCE } } },
		'/instance/delete': { body: { code: 0, data: { serviceId: 's1' } } },
	});
	const client = serviceBackendSubsystem.clientCreate({ backend: BACKEND, credentialGet, fetchFn: subsystem.fetchFn });
	assert.deepEqual((await client.instanceCreate({ templateName: 'livestream' })).data, INSTANCE);
	assert.equal(subsystem.callList.find((one) => one.path === '/instance/create').body.templateName, 'livestream');
	assert.equal((await client.instanceUpdate({ serviceId: 's1', name: 'Studio' })).data.name, 'Studio');
	assert.equal((await client.instanceEnableSet('s1', false)).data.status, 'disabled');
	assert.deepEqual(subsystem.callList.find((one) => one.path === '/instance/enable').body.isEnabled, false);
	assert.deepEqual((await client.instanceResolve({ templateName: 'livestream' })).data, INSTANCE);
	assert.equal(subsystem.callList.find((one) => one.path === '/instance/resolve').query.templateName, 'livestream');
	assert.deepEqual((await client.instanceDelete('s1')).data, { serviceId: 's1' });
});

test('a sync api answers its own answer; an async api its job', async () => {
	const job = { serviceId: 's1', jobId: 'j1', api: 'reindex', status: 'queued' };
	let answer = { body: { code: 0, data: { session: { state: 'starting' } } } };
	const subsystem = subsystemFake({ '/status': STATUS, get '/api/call'() { return answer; }, '/job/get': { body: { code: 0, data: { job: { ...job, status: 'done' } } } } });
	const client = serviceBackendSubsystem.clientCreate({ backend: BACKEND, credentialGet, fetchFn: subsystem.fetchFn });
	assert.deepEqual((await client.apiCall({ serviceId: 's1' }, 'sessionStart', { durationMinute: 60 })).data, { session: { state: 'starting' } });
	const call = subsystem.callList.find((one) => one.path === '/api/call');
	assert.deepEqual(call.body.target, { serviceId: 's1' });
	assert.deepEqual(call.body.params, { durationMinute: 60 });
	answer = { body: { code: 0, data: { job } } };
	assert.deepEqual((await client.apiCall({ serviceId: 's1' }, 'reindex')).data, job);
	// what a sync api answered under the key "job" is left as it is: it names no job of this api
	answer = { body: { code: 0, data: { job: { title: 'a job of the service itself' } } } };
	assert.deepEqual((await client.apiCall({ serviceId: 's1' }, 'jobTitleGet')).data, { job: { title: 'a job of the service itself' } });
	assert.equal((await client.jobGet('s1', 'j1')).data.status, 'done');
	assert.deepEqual(subsystem.callList.find((one) => one.path === '/job/get').query.jobId, 'j1');
});

test('a refusal comes back as the subsystem said it', async () => {
	const subsystem = subsystemFake({ '/status': STATUS, '/instance/create': { status: 403, body: { code: -8, message: 'the account may not use the template', data: { reason: 'audience' } } } });
	const client = serviceBackendSubsystem.clientCreate({ backend: BACKEND, credentialGet, fetchFn: subsystem.fetchFn });
	assert.deepEqual(await client.instanceCreate({ templateName: 'livestream' }), { code: -8, message: 'the account may not use the template', data: { reason: 'audience' } });
});

test('a backend that names no auth provider is asked without a credential', async () => {
	const subsystem = subsystemFake({ '/status': { body: { code: 0, data: { auth: { kind: 'none' } } } }, '/registry': { body: { code: 0, data: { templateList: [] } } } });
	const client = serviceBackendSubsystem.clientCreate({ backend: { ...BACKEND, auth: undefined }, credentialGet: undefined, fetchFn: subsystem.fetchFn });
	assert.equal((await client.registryGet()).code, 0);
	assert.equal(subsystem.callList.find((one) => one.path === '/registry').headers.Authorization, undefined);
});

test('with the credential of a link the subsystem is asked at its link door: a template, a call, and the channel a call is listened to on', async () => {
	const template = { templateId: 't1', name: 'livestream', module: { entryUrl: 'https://module.example.com/remoteEntry.js', module: './service' } };
	const subsystem = subsystemFake({
		'/status': { body: { code: 0, data: { ...STATUS.body.data, channel: { isOn: true } } } },
		'/l/template/get': { body: { code: 0, data: { template } } },
		'/l/instance/resolve': { body: { code: 0, data: { instance: INSTANCE } } },
		'/l/api/call': { body: { code: 0, data: { text: 'hello' } } },
		// a link that only reads is not given a channel: the call is made all the same, and answered
		'/l/channel/open': { status: 403, body: { code: -8, message: 'this link only reads', data: { reason: 'linkReadOnly' } } },
	});
	const credentialOfLink = async () => ({ code: 0, message: '', data: { token: 'lt_1', tokenType: 'Link', pathPrefix: '/l' } });
	const client = serviceBackendSubsystem.clientCreate({ backend: BACKEND, credentialGet: credentialOfLink, fetchFn: subsystem.fetchFn, WebSocketClass: function WebSocketNone() {} });
	// the template as the registry would list it, where a link is answered no registry
	assert.deepEqual((await client.templateGet({ templateName: 'livestream' })).data, template);
	assert.deepEqual(client.moduleOfTemplateGet(template), { entryUrl: 'https://module.example.com/remoteEntry.js', module: './service' });
	assert.deepEqual((await client.instanceResolve({ templateName: 'livestream' })).data, INSTANCE);
	assert.deepEqual((await client.apiStream({ templateName: 'livestream' }, 'messageList', {})).data, { text: 'hello' });
	const askedList = subsystem.callList.filter((one) => one.path !== '/status');
	assert.deepEqual(askedList.map((one) => `${one.method} ${one.path}`), ['GET /l/template/get', 'GET /l/instance/resolve', 'POST /l/channel/open', 'POST /l/api/call']);
	assert.equal(askedList.every((one) => one.headers.Authorization === 'Link lt_1'), true);
	assert.equal(subsystem.callList.filter((one) => one.path === '/status').every((one) => one.headers.Authorization === undefined), true);
});
