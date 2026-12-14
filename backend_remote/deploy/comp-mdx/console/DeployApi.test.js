import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deployApiCreate } from './DeployApi.js';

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

const STATUS = { code: 0, data: { service: 'react-doc-deploy', clientInstanceHeader: 'X-Client-Instance-Id', auth: { kind: 'cognito' } } };
const CREDENTIAL = async () => ({ code: 0, message: '', data: { token: 'token-1' } });

test('a read names its thing in the query, with the credential and the zone of the reader', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: { buildId: 'b1', path: 'assets', itemList: [] } } }));
	const api = deployApiCreate({ url: 'https://deploy.example.com/', fetchFn: service.fetchFn, credentialGet: CREDENTIAL, clientInstanceIdGet: () => 'page-1' });
	const result = await api.buildFileList({ buildId: 'b1', path: 'assets' });
	assert.equal(result.data.path, 'assets');
	const call = service.callList.find((one) => one.url.includes('/build/file/list'));
	assert.equal(call.method, 'GET');
	assert.equal(call.headers.Authorization, 'Bearer token-1');
	assert.equal(call.headers['X-Client-Instance-Id'], 'page-1');
	const query = new URL(call.url).searchParams;
	assert.deepEqual([query.get('buildId'), query.get('path')], ['b1', 'assets']);
	assert.match(query.get('timeZone'), /^[+-]\d\d$/);
});

test('who sees a deployment is set by one request; what the service refuses comes back as it is', async () => {
	const refusal = { code: -1, message: 'view.audience is one of public, account, member, owner', data: null };
	const service = serviceFake((url, init) => {
		if (url.pathname === '/status') return { body: STATUS };
		return JSON.parse(init.body).view.audience === 'nobody' ? { status: 400, body: { code: -1, message: refusal.message } } : { body: { code: 0, data: { deployment: { deploymentId: 'd1' } } } };
	});
	const api = deployApiCreate({ url: 'https://deploy.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	const view = { audience: 'member', memberList: ['alice'], roleList: [] };
	assert.equal((await api.deploymentAccessSet({ deploymentId: 'd1', view })).code, 0);
	const call = service.callList.find((one) => one.url.endsWith('/deployment/access/set'));
	assert.equal(call.method, 'POST');
	assert.deepEqual([call.body.deploymentId, call.body.view], ['d1', view]);
	assert.deepEqual(await api.deploymentAccessSet({ deploymentId: 'd1', view: { audience: 'nobody' } }), refusal);
});

test('a build is asked for, placed and withdrawn by the routes of the contract', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: { action: { actionId: 'a1' } } } }));
	const api = deployApiCreate({ url: 'https://deploy.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	await api.buildCreate({ deploymentId: 'd1' });
	await api.releaseCreate({ deploymentId: 'd1', targetId: 't1', buildId: 'b1' });
	await api.releaseWithdraw({ targetId: 't1' });
	await api.addressCreate({ host: 'docs.example.dev', endpoint: { kind: 'target', targetId: 't1' } });
	await api.environmentLibrarySet({ environmentId: 'e1', libraryList: [{ libraryId: 'l1' }], revisionBase: 2 });
	const asked = service.callList.filter((one) => !one.url.endsWith('/status')).map((one) => `${one.method} ${new URL(one.url).pathname}`);
	assert.deepEqual(asked, ['POST /build/create', 'POST /release/create', 'POST /release/withdraw', 'POST /address/create', 'POST /environment/library/set']);
	assert.deepEqual(service.callList.find((one) => one.url.endsWith('/release/create')).body.buildId, 'b1');
	assert.deepEqual(service.callList.find((one) => one.url.endsWith('/address/create')).body.endpoint, { kind: 'target', targetId: 't1' });
	assert.equal(service.callList.find((one) => one.url.endsWith('/environment/library/set')).body.revisionBase, 2);
});

test('the way in asks who a target is for without a credential, and enters with the one of the session', async () => {
	const service = serviceFake((url) => {
		if (url.pathname === '/status') return { body: STATUS };
		if (url.pathname === '/gate/info') return { body: { code: 0, data: { key: 'abc123', name: 'Site', audience: 'owner', auth: { kind: 'cognito' } } } };
		return { status: 403, body: { code: -8, message: 'this site is not for this account', data: { reason: 'notInAudience' } } };
	});
	let credentialCount = 0;
	const api = deployApiCreate({ url: 'https://deploy.example.com', fetchFn: service.fetchFn, credentialGet: async () => { credentialCount += 1; return CREDENTIAL(); } });
	assert.equal((await api.gateInfo({ key: 'abc123' })).data.audience, 'owner');
	const info = service.callList.find((one) => one.url.includes('/gate/info'));
	assert.equal(info.headers.Authorization, undefined);
	assert.equal(new URL(info.url).searchParams.get('key'), 'abc123');
	assert.equal(credentialCount, 0, 'nobody is asked to be signed in for /gate/info');
	const entered = await api.gateEnter({ key: 'abc123' });
	assert.deepEqual([entered.code, entered.data.reason], [-8, 'notInAudience']);
	assert.equal(service.callList.find((one) => one.url.endsWith('/gate/enter')).headers.Authorization, 'Bearer token-1');
	// a way in without a key in its address asks by its host; at a product, for one way in by its word
	await api.gateInfo({ host: 'cv.example.dev', gate: 'join' });
	const byHost = new URL(service.callList.filter((one) => one.url.includes('/gate/info')).pop().url).searchParams;
	assert.deepEqual([byHost.get('key'), byHost.get('host'), byHost.get('gate')], [null, 'cv.example.dev', 'join']);
});

test('a product is made and changed by the routes of the contract, one aspect a request', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: { product: { productId: 'p1' } } } }));
	const api = deployApiCreate({ url: 'https://deploy.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	await api.productCreate({});
	await api.productMetaSet({ productId: 'p1', name: 'CV', says: 'Your application documents.' });
	await api.productPermissionSet({ productId: 'p1', permission: { role: 'product-cv' } });
	await api.productPartSet({ productId: 'p1', partList: [{ path: '', deploymentId: 'd1' }, { path: 'guide', deploymentId: 'd2' }] });
	await api.productEntrySet({ productId: 'p1', entry: { portalId: 'frontend:w1/desk' } });
	await api.productGateSet({ productId: 'p1', gateList: [{ key: 'join', intent: 'signUp', policy: 'cv', isDefault: true }] });
	await api.productCheck({ productId: 'p1' });
	await api.productGet({ productId: 'p1' });
	await api.productList({});
	await api.productDelete({ productId: 'p1' });
	const askedList = service.callList.filter((one) => !one.url.endsWith('/status'));
	assert.deepEqual(askedList.map((one) => `${one.method} ${new URL(one.url).pathname}`), [
		'POST /product/create', 'POST /product/meta/set', 'POST /product/permission/set', 'POST /product/part/set', 'POST /product/entry/set', 'POST /product/gate/set',
		'GET /product/check', 'GET /product/get', 'GET /product/list', 'POST /product/delete',
	]);
	assert.deepEqual(askedList[2].body.permission, { role: 'product-cv' });
	assert.deepEqual(askedList[3].body.partList, [{ path: '', deploymentId: 'd1' }, { path: 'guide', deploymentId: 'd2' }]);
	assert.deepEqual(askedList[4].body.entry, { portalId: 'frontend:w1/desk' });
	assert.deepEqual(askedList[5].body.gateList, [{ key: 'join', intent: 'signUp', policy: 'cv', isDefault: true }]);
	assert.equal(new URL(askedList[6].url).searchParams.get('productId'), 'p1');
});

test('a target of a product is made for it, and placed by itself: no deployment is named', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: { target: { targetId: 't9' }, action: { actionId: 'a1' } } } }));
	const api = deployApiCreate({ url: 'https://deploy.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	await api.targetCreate({ targetType: 'product', productId: 'p1' });
	await api.releaseCreate({ targetId: 't9' });
	const [made, placed] = service.callList.filter((one) => !one.url.endsWith('/status'));
	assert.equal(new URL(made.url).pathname, '/target/create');
	assert.deepEqual([made.body.targetType, made.body.productId], ['product', 'p1']);
	assert.equal(new URL(placed.url).pathname, '/release/create');
	assert.equal(placed.body.targetId, 't9');
	assert.equal('deploymentId' in placed.body, false);
	assert.equal('buildId' in placed.body, false);
});

test('nobody signed in: a request that needs a session answers what the auth layer said', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: {} } }));
	const api = deployApiCreate({ url: 'https://deploy.example.com', fetchFn: service.fetchFn, credentialGet: async () => ({ code: -7, message: 'nobody is signed in', data: null }) });
	assert.deepEqual(await api.gateEnter({ key: 'abc123' }), { code: -7, message: 'nobody is signed in', data: null });
	assert.equal(service.callList.some((one) => one.url.endsWith('/gate/enter')), false);
});

test('a service without accounts is asked without a credential; the maintenance routes are not offered', async () => {
	const service = serviceFake(() => ({ body: { code: 0, data: { auth: { kind: 'none' } } } }));
	const api = deployApiCreate({ url: 'http://127.0.0.1:45203', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	await api.overviewGet();
	assert.equal(service.callList.find((one) => one.url.includes('/overview')).headers.Authorization, undefined);
	assert.equal(Object.keys(api).some((name) => name.toLowerCase().includes('maintain')), false);
});

test('what a platform answers before the service runs is turned into the one shape', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { status: 401, body: { message: 'Unauthorized' } }));
	const api = deployApiCreate({ url: 'https://deploy.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	const result = await api.overviewGet();
	assert.equal(result.code, -7);
	assert.match(result.message, /deployment service/);
});

test('the versions a deployment builds are set, and a product is upgraded, by the routes of the contract', async () => {
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: 0, data: {} } }));
	const api = deployApiCreate({ url: 'https://deploy.example.com', fetchFn: service.fetchFn, credentialGet: CREDENTIAL });
	await api.deploymentVersionSet({ deploymentId: 'd1', mode: 'version', isLatest: true });
	await api.deploymentVersionSet({ deploymentId: 'd1', mode: 'version', versionByDocPageId: { p1: 1, p2: 1 } });
	await api.productUpgrade({ productId: 'r1' });
	const asked = service.callList.filter((one) => !one.url.endsWith('/status'));
	assert.deepEqual(asked.map((one) => `${one.method} ${new URL(one.url).pathname}`), ['POST /deployment/version/set', 'POST /deployment/version/set', 'POST /product/upgrade']);
	assert.deepEqual([asked[0].body.mode, asked[0].body.isLatest], ['version', true]);
	assert.deepEqual(asked[1].body.versionByDocPageId, { p1: 1, p2: 1 });
	assert.equal(asked[2].body.productId, 'r1');
});

test('the way in of a link is asked as anybody: the token of the link in the body, nothing of a session', async () => {
	const entered = { code: 0, message: '', data: { token: 'v1.1.2.u.s', cookieName: 'rdg_abc123', maxAgeSec: 3600, audience: 'permission' } };
	const service = serviceFake((url) => (url.pathname === '/status' ? { body: STATUS } : { body: entered }));
	// the page holds a session of a link: its credential is not what this request is sent with
	const credentialGet = async () => ({ code: 0, message: '', data: { token: 'lt_1', tokenType: 'Link', pathPrefix: '/l' } });
	const api = deployApiCreate({ url: 'https://deploy.example.com', fetchFn: service.fetchFn, credentialGet });
	assert.deepEqual(await api.gateLinkEnter({ key: 'abc123', token: 'lt_1' }), entered);
	assert.equal(service.callList.length, 1);
	const [call] = service.callList;
	assert.deepEqual([call.method, call.url], ['POST', 'https://deploy.example.com/gate/link/enter']);
	assert.equal(call.headers.Authorization, undefined);
	assert.deepEqual([call.body.key, call.body.token], ['abc123', 'lt_1']);
	// what is at the address is asked without a way in by its word: the default one is answered
	await api.gateInfo({ key: 'abc123', host: '', gate: '' });
	assert.equal(service.callList.at(-1).url, 'https://deploy.example.com/gate/info?key=abc123');
});

