import assert from 'node:assert/strict';
import { test } from 'node:test';
import { vaultApiCreate } from './VaultApi.js';

// a service standing in for fetch: it notes what it was asked and answers what the test says
function serviceFake(answerOf) {
	const callList = [];
	const fetchFn = async (url, init) => {
		callList.push({ url, method: init.method, headers: init.headers, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
		const answer = answerOf(new URL(url), init);
		return { status: answer.status ?? 200, json: async () => answer.body };
	};
	return { callList, fetchFn };
}

const STATUS = { code: 0, data: { service: 'react-doc-vault', clientInstanceHeader: 'X-Client-Instance-Id', auth: { kind: 'cognito' } } };
const CREDENTIAL = async () => ({ code: 0, message: '', data: { token: 'token-1' } });

test('a read of files names its root and its path in the query, with the credential', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: { rootId: 'p1', path: 'guide', revision: 3, itemList: [] } } }));
	const api = vaultApiCreate({ url: 'https://vault.example.com/', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	const result = await api.fileList({ vaultId: 'v1', rootId: 'p1', path: 'guide' });
	assert.equal(result.data.revision, 3);
	const call = service.callList.find((one) => one.url.includes('/file/list'));
	assert.equal(call.method, 'GET');
	assert.equal(call.headers.Authorization, 'Bearer token-1');
	const query = new URL(call.url).searchParams;
	assert.deepEqual([query.get('vaultId'), query.get('rootId'), query.get('path')], ['v1', 'p1', 'guide']);
});

test('a change list is one json body; what the service refuses comes back as it is', async () => {
	const refusal = { code: -2, message: 'guide/a.md was changed meanwhile: read it again', data: { reason: 'changed', path: 'guide/a.md', hash: 'abc' } };
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { status: 409, body: refusal }));
	const api = vaultApiCreate({ url: 'https://vault.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	const changeList = [{ op: 'write', path: 'guide/a.md', text: '# A\n', hashBase: 'old' }];
	assert.deepEqual(await api.fileChange({ vaultId: 'v1', rootId: 'p1', changeList }), refusal);
	const call = service.callList.find((one) => one.url.endsWith('/file/change'));
	assert.equal(call.method, 'POST');
	assert.deepEqual(call.body.changeList, changeList);
});

test('the state of a doc page is set by one request naming the doc page and the state', async () => {
	const refusal = { code: -2, message: '2 workspace(s) mount this doc page: take it out of them first', data: { reason: 'held', workspaceIdList: ['w1', 'w2'] } };
	const service = serviceFake((url, init) => {
		if (url.pathname === '/status') return { body: STATUS };
		return JSON.parse(init.body).state === 'trashed' ? { status: 409, body: refusal } : { body: { code: 0, data: { docPage: { docPageId: 'p1', state: 'archived' } } } };
	});
	const api = vaultApiCreate({ url: 'https://vault.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	assert.equal((await api.docPageStateSet({ vaultId: 'v1', docPageId: 'p1', state: 'archived' })).data.docPage.state, 'archived');
	const call = service.callList.find((one) => one.url.endsWith('/doc-page/state/set'));
	assert.equal(call.method, 'POST');
	assert.deepEqual([call.body.vaultId, call.body.docPageId, call.body.state], ['v1', 'p1', 'archived']);
	assert.deepEqual(await api.docPageStateSet({ vaultId: 'v1', docPageId: 'p1', state: 'trashed' }), refusal);
});

test('an upload: an address asked for, then the bytes put to it as it says, without the credential', async () => {
	const begun = { uploadId: 'u1', url: 'https://store.example.com/put/u1?signed=1', method: 'PUT', headerMap: { 'Content-Type': 'application/zip' }, size: 5, expireSec: 3600 };
	const service = serviceFake((url) => {
		if (url.pathname === '/status') return { body: STATUS };
		if (url.pathname === '/upload/begin') return { body: { code: 0, data: begun } };
		return { status: 200, body: undefined };
	});
	const api = vaultApiCreate({ url: 'https://vault.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	const body = { size: 5, type: 'application/zip' };
	assert.deepEqual(await api.uploadSend(body), { code: 0, message: '', data: { uploadId: 'u1' } });
	assert.deepEqual(service.callList.find((one) => one.url.endsWith('/upload/begin')).body.size, 5);
	const put = service.callList.find((one) => one.url.startsWith('https://store.example.com'));
	assert.equal(put.method, 'PUT');
	assert.deepEqual(put.headers, { 'Content-Type': 'application/zip' });
	assert.equal(put.body, body);
});

test('an upload the address refuses, or that is over a limit, says so', async () => {
	const service = serviceFake((url) => {
		if (url.pathname === '/status') return { body: STATUS };
		if (url.pathname === '/upload/begin') return { body: { code: 0, data: { uploadId: 'u1', url: 'https://store.example.com/put/u1', method: 'PUT', headerMap: {} } } };
		return { status: 403, body: undefined };
	});
	const api = vaultApiCreate({ url: 'https://vault.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	const refused = await api.uploadSend({ size: 5, type: '' });
	assert.equal(refused.code, -1);
	assert.match(refused.message, /403/);
	const over = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { status: 413, body: { code: -10, message: 'the upload is too large', data: { limit: 'uploadSizeMax' } } }));
	const apiOver = vaultApiCreate({ url: 'https://vault.example.com', fetchFn: over.fetchFn, credentialGet: CREDENTIAL });
	assert.equal((await apiOver.uploadSend({ size: 9, type: '' })).data.limit, 'uploadSizeMax');
	assert.equal(over.callList.some((one) => one.method === 'PUT'), false, 'nothing is put when no address was given');
});

test('a service without accounts is asked without a credential; the maintenance routes are not offered', async () => {
	const service = serviceFake(() => ({ body: { code: 0, data: {} } }));
	const api = vaultApiCreate({ url: 'http://127.0.0.1:45198', fetchFn: service.fetchFn });
	await api.overviewGet();
	assert.equal(service.callList[0].headers.Authorization, undefined);
	assert.equal(Object.keys(api).some((name) => name.toLowerCase().includes('maintain')), false);
});

test('the versions of a doc page are read, frozen, noted, removed and downloaded by the routes of the contract', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: {} } }));
	const api = vaultApiCreate({ url: 'https://vault.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	await api.versionList({ vaultId: 'v1', docPageId: 'p1' });
	await api.versionFileList({ vaultId: 'v1', docPageId: 'p1', version: 2, path: 'doc' });
	await api.versionCreate({ vaultId: 'v1', docPageId: 'p1' });
	await api.versionMetaSet({ vaultId: 'v1', docPageId: 'p1', version: 1, note: 'first' });
	await api.versionDelete({ vaultId: 'v1', docPageId: 'p1', version: 1 });
	await api.versionUrl({ vaultId: 'v1', docPageId: 'p1', version: 2 });
	const asked = service.callList.filter((one) => !one.url.endsWith('/status')).map((one) => `${one.method} ${new URL(one.url).pathname}`);
	assert.deepEqual(asked, ['GET /version/list', 'GET /version/file/list', 'POST /version/create', 'POST /version/meta/set', 'POST /version/delete', 'POST /version/url']);
	const fileQuery = new URL(service.callList.find((one) => one.url.includes('/version/file/list')).url).searchParams;
	assert.deepEqual([fileQuery.get('docPageId'), fileQuery.get('version'), fileQuery.get('path')], ['p1', '2', 'doc']);
	const { timeZone: _zone, ...noteBody } = service.callList.find((one) => one.url.endsWith('/version/meta/set')).body;
	assert.deepEqual(noteBody, { vaultId: 'v1', docPageId: 'p1', version: 1, note: 'first' });
});

test('the keys of the account are listed, made and revoked by the routes every service gives keys with', async () => {
	const service = serviceFake((url) => {
		if (url.pathname === '/status') return { body: STATUS };
		if (url.pathname === '/key/create') return { body: { code: 0, data: { key: { keyId: 'k1', name: 'Desk' }, token: 'rdk_u1_k1_00' } } };
		return { body: { code: 0, data: { keyList: [] } } };
	});
	const api = vaultApiCreate({ url: 'https://vault.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	await api.keyList({});
	const grantList = [{ permission: 'version.push', vaultId: 'v1', docPageId: 'p1' }];
	const made = await api.keyCreate({ name: 'Desk', grantList, expireDay: 30 });
	assert.equal(made.data.token, 'rdk_u1_k1_00', 'the token is answered once, to whoever made the key');
	await api.keyRevoke({ keyId: 'k1' });
	const asked = service.callList.filter((one) => !one.url.endsWith('/status')).map((one) => `${one.method} ${new URL(one.url).pathname}`);
	assert.deepEqual(asked, ['GET /key/list', 'POST /key/create', 'POST /key/revoke']);
	const { timeZone: _zoneKey, ...keyBody } = service.callList.find((one) => one.url.endsWith('/key/create')).body;
	assert.deepEqual(keyBody, { name: 'Desk', grantList, expireDay: 30 });
	assert.equal(service.callList.find((one) => one.url.endsWith('/key/create')).headers.Authorization, 'Bearer token-1', 'a key is made by a session, never by a key');
});
