import assert from 'node:assert/strict';
import { test } from 'node:test';
import { codeApiCreate, timeZoneTextGet } from './CodeApi.js';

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

const STATUS = { code: 0, data: { service: 'react-doc-code', clientInstanceHeader: 'X-Client-Instance-Id', auth: { kind: 'cognito' } } };

test('the zone of a request is the hours of the browser', () => {
	assert.match(timeZoneTextGet(), /^[+-]\d{2}$/);
});

test('a read sends the credential, the client instance where the status names it, and its zone', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: { repoList: [] } } }));
	const api = codeApiCreate({
		url: 'https://code.example.com/', fetchFn: service.fetchFn,
		credentialGet: async () => ({ code: 0, message: '', data: { token: 'token-1' } }),
		clientInstanceIdGet: () => 'instance0001',
	});
	const result = await api.overviewGet();
	assert.deepEqual(result, { code: 0, message: '', data: { repoList: [] } });
	const call = service.callList.find((one) => one.url.includes('/overview'));
	assert.equal(call.headers.Authorization, 'Bearer token-1');
	assert.equal(call.headers['X-Client-Instance-Id'], 'instance0001');
	assert.match(call.url, /^https:\/\/code\.example\.com\/overview\?timeZone=/);
	// the status is asked once, without a credential
	assert.equal(service.callList.filter((one) => one.url.endsWith('/status')).length, 1);
	assert.equal(service.callList.find((one) => one.url.endsWith('/status')).headers.Authorization, undefined);
});

test('a write is a json body; a refusal of the service comes back as it is', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { status: 409, body: { code: -2, message: 'added already', data: { repoId: 'r1' } } }));
	const api = codeApiCreate({ url: 'https://code.example.com', fetchFn: service.fetchFn, credentialGet: async () => ({ code: 0, data: { token: 't' } }) });
	const result = await api.repoAdd({ url: 'https://github.com/a/b' });
	assert.deepEqual(result, { code: -2, message: 'added already', data: { repoId: 'r1' } });
	const call = service.callList.find((one) => one.url.endsWith('/repo/add'));
	assert.equal(call.method, 'POST');
	assert.equal(call.body.url, 'https://github.com/a/b');
	assert.match(call.body.timeZone, /^[+-]\d{2}$/);
});

test('nobody signed in: the answer of the auth layer, and nothing of the account is asked', async () => {
	const service = serviceFake(() => ({ body: STATUS }));
	const api = codeApiCreate({ url: 'https://code.example.com', fetchFn: service.fetchFn, credentialGet: async () => ({ code: -7, message: 'not signed in' }) });
	assert.deepEqual(await api.overviewGet(), { code: -7, message: 'not signed in', data: null });
	// only what the service is was asked: it decides whether a credential is needed at all
	assert.deepEqual(service.callList.map((one) => new URL(one.url).pathname), ['/status']);
});

test('what a platform answers itself is read by its http status', async () => {
	for (const [status, code] of [[401, -7], [403, -8], [429, -10], [413, -10], [503, -1]]) {
		const service = serviceFake(() => ({ status, body: { message: 'Unauthorized' } }));
		const api = codeApiCreate({ url: 'https://code.example.com', fetchFn: service.fetchFn });
		assert.equal((await api.overviewGet()).code, code, `http ${status}`);
	}
});

test('a service that is not reached is said so; one without accounts is asked without a credential', async () => {
	const api = codeApiCreate({ url: 'http://127.0.0.1:1', fetchFn: async () => { throw new Error('refused'); } });
	const result = await api.statusGet();
	assert.equal(result.code, -9);
	assert.match(result.message, /not reached/);
	const service = serviceFake(() => ({ body: { code: 0, data: {} } }));
	const local = codeApiCreate({ url: 'http://127.0.0.1:45199', fetchFn: service.fetchFn });
	await local.overviewGet();
	assert.equal(service.callList[0].headers.Authorization, undefined);
});
