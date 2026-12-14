import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deployApiCreate } from '../console/DeployApi.js';
import { GATE_LINK_OUTCOME_ENDED, GATE_LINK_OUTCOME_ENTERED, GATE_LINK_OUTCOME_ERROR, GATE_LINK_OUTCOME_REFUSED, gateLinkEnter } from './gate-link.js';

// the way in asked for a visitor who came by a link of an account
// (@react-doc/backend_remote/account-link/doc/README.md#the-deployment-service-a-product): the
// deployment service is a fetch of the test's own; the auth layer is the part of it the way in asks

const CONSUMER = { kind: 'component', id: 'remote-deploy.gate', label: 'Way in of a deployed site' };
const REF = 'frontend:acc';

function serviceFake(answerOf) {
	const callList = [];
	const fetchFn = async (url, init) => {
		callList.push({ url, method: init.method, headers: init.headers, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
		const answer = answerOf(new URL(url), init);
		return { status: answer.status ?? 200, json: async () => answer.body };
	};
	return { callList, fetchFn };
}

// the session of a link as the auth layer holds it: a refusal handed on ends it when it says so
function authFake({ credential = { code: 0, message: '', data: { token: 'lt_1', tokenType: 'Link', pathPrefix: '/l' } } } = {}) {
	const state = { isLink: true, takenList: [], policyTakenList: [] };
	return {
		state,
		credentialGet: async () => credential,
		sessionLinkGet: () => (state.isLink ? { linkId: 'k1', permission: 'read', app: 'app-1', timeExpire: null } : null),
		linkRefusalTake: (ref, result) => {
			state.takenList.push([ref, result.code, result.data?.reason ?? '']);
			const isEnded = result.code === -7 && ['linkUnknown', 'linkRevoked', 'linkExpired', 'accountDisabled'].includes(result.data?.reason);
			if (isEnded) state.isLink = false;
			return isEnded;
		},
		policyTake: async (ref, policy) => { state.policyTakenList.push(policy); return { code: 0 }; },
	};
}

const apiMake = (service, authStore) => deployApiCreate({ url: 'https://deploy.example.com', fetchFn: service.fetchFn, credentialGet: () => authStore.credentialGet(REF, { consumer: CONSUMER }) });

test('a visitor who holds a link enters by it: its token is sent as anybody would send it, and the cookie comes back', async () => {
	const cookie = { token: 'v1.1.2.u.s', cookieName: 'rdg_abc123', maxAgeSec: 3600, audience: 'permission' };
	const service = serviceFake(() => ({ body: { code: 0, message: '', data: cookie } }));
	const authStore = authFake();
	const result = await gateLinkEnter({ api: apiMake(service, authStore), authStore, providerRef: REF, key: 'abc123', consumer: CONSUMER });
	assert.equal(result.outcome, GATE_LINK_OUTCOME_ENTERED);
	assert.deepEqual(result.entered.data, cookie);
	// one request: no /gate/enter, no credential header, no link door
	assert.deepEqual(service.callList.map((call) => [call.method, call.url, call.headers.Authorization, call.body.key, call.body.token]), [
		['POST', 'https://deploy.example.com/gate/link/enter', undefined, 'abc123', 'lt_1'],
	]);
	assert.deepEqual(authStore.state.policyTakenList, []);
});

test('a link that works no more ends its session, so the way in offers its sign-in', async () => {
	for (const reason of ['linkRevoked', 'linkExpired', 'linkUnknown']) {
		const service = serviceFake(() => ({ body: { code: -7, message: 'refused', data: { reason } } }));
		const authStore = authFake();
		const result = await gateLinkEnter({ api: apiMake(service, authStore), authStore, providerRef: REF, key: 'abc123', consumer: CONSUMER });
		assert.equal(result.outcome, GATE_LINK_OUTCOME_ENDED);
		assert.deepEqual(result.entered.data, { reason });
		assert.deepEqual(authStore.state.takenList, [[REF, -7, reason]]);
		assert.equal(authStore.sessionLinkGet(REF), null);
	}
	// a link that ended by the clock before it was sent: nothing is asked of the service
	const service = serviceFake(() => ({ body: {} }));
	const authStore = authFake({ credential: { code: -7, message: 'The link works no more' } });
	authStore.state.isLink = false;
	const result = await gateLinkEnter({ api: apiMake(service, authStore), authStore, providerRef: REF, key: 'abc123', consumer: CONSUMER });
	assert.deepEqual([result.outcome, result.entered.message], [GATE_LINK_OUTCOME_ENDED, 'The link works no more']);
	assert.equal(service.callList.length, 0);
});

test('a link of an account the target does not let in is refused, and stays the session of the tab; no policy is taken', async () => {
	const service = serviceFake(() => ({ body: { code: -8, message: 'not for this account', data: { reason: 'notInAudience', audience: 'permission', role: 'product-cv', policy: 'cv' } } }));
	const authStore = authFake();
	const result = await gateLinkEnter({ api: apiMake(service, authStore), authStore, providerRef: REF, key: 'abc123', consumer: CONSUMER });
	assert.deepEqual([result.outcome, result.entered.code, result.entered.data.reason], [GATE_LINK_OUTCOME_REFUSED, -8, 'notInAudience']);
	assert.notEqual(authStore.sessionLinkGet(REF), null);
	assert.deepEqual(authStore.state.policyTakenList, []);
	assert.equal(service.callList.length, 1);
	// a -7 the auth layer does not end the session by is a refusal too, never a sign-in under a live link
	const odd = serviceFake(() => ({ body: { code: -7, message: 'not now', data: { reason: 'somethingElse' } } }));
	const authOdd = authFake();
	assert.equal((await gateLinkEnter({ api: apiMake(odd, authOdd), authStore: authOdd, providerRef: REF, key: 'abc123', consumer: CONSUMER })).outcome, GATE_LINK_OUTCOME_REFUSED);
	// a service that is not reached, or has no such route
	const down = serviceFake(() => ({ status: 404, body: { message: 'Not Found' } }));
	const authDown = authFake();
	assert.equal((await gateLinkEnter({ api: apiMake(down, authDown), authStore: authDown, providerRef: REF, key: 'abc123', consumer: CONSUMER })).outcome, GATE_LINK_OUTCOME_ERROR);
});
