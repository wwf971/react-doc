import assert from 'node:assert/strict';
import { test } from 'node:test';
import { signUpRefusalReasonGet, signUpRefusalText } from './cognito-api.js';
import { authorizeUrlBuild, federatedProviderList, federatedReturnRead, federatedReturnTake, pkceChallengeBuild, redirectUriGet, sessionIsFederated } from './cognito-federated.js';

const CONFIG = {
  region: 'us-east-1', userPoolId: 'us-east-1_X', clientId: 'client-doc',
  federated: { domain: 'pool.auth.us-east-1.amazoncognito.com', clientId: 'client-google', scopeList: [], providerList: [{ id: 'Google', way: 'google', label: 'Google' }] },
};
const PENDING_KEY = 'react-doc.auth.cognito.federated';

// the storage of a tab, for the time of one test
function tabStorageMake(pending) {
  const map = new Map(pending ? [[PENDING_KEY, JSON.stringify(pending)]] : []);
  globalThis.sessionStorage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value), removeItem: (key) => map.delete(key) };
  return map;
}

test('a refusal of a registration is read by its word', () => {
  assert.equal(signUpRefusalReasonGet('PreSignUp failed with error signUpRefused:notListed this address may not register here.'), 'notListed');
  assert.equal(signUpRefusalText('PreSignUp failed with error signUpRefused:notListed this address may not register here.'), 'This address may not register here.');
  assert.equal(signUpRefusalText('PreSignUp failed with error signUpRefused:somethingNew the words of the service.'), 'the words of the service.');
  assert.equal(signUpRefusalText('PreSignUp failed with error Task timed out'), 'Task timed out');
  assert.equal(signUpRefusalReasonGet(''), '');
});

test('the proof key and the address the page is left for', async () => {
  // RFC 7636, appendix B
  assert.equal(await pkceChallengeBuild('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'), 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
  assert.equal(redirectUriGet('https://center.example/?portal=frontend%3Aa%2Fhome#x'), 'https://center.example/');
  const url = new URL(authorizeUrlBuild(CONFIG, { providerId: 'Google', state: 'state-1', challenge: 'challenge-1', redirectUri: 'https://center.example/' }));
  assert.equal(`${url.origin}${url.pathname}`, 'https://pool.auth.us-east-1.amazoncognito.com/oauth2/authorize');
  assert.deepEqual(
    Object.fromEntries(url.searchParams),
    {
      identity_provider: 'Google', response_type: 'code', client_id: 'client-google', redirect_uri: 'https://center.example/',
      scope: 'openid email profile aws.cognito.signin.user.admin', state: 'state-1', code_challenge: 'challenge-1', code_challenge_method: 'S256',
    },
  );
});

test('the providers of a pool are those its config names', () => {
  assert.deepEqual(federatedProviderList(CONFIG).map((one) => one.id), ['Google']);
  assert.deepEqual(federatedProviderList({ ...CONFIG, federated: undefined }), []);
  assert.deepEqual(federatedProviderList({ ...CONFIG, federated: { ...CONFIG.federated, domain: '' } }), []);
});

test('an address is the answer to a sign-in only when the tab began it', () => {
  tabStorageMake(undefined);
  assert.equal(federatedReturnRead('https://center.example/?code=abc&state=state-1'), undefined);
  tabStorageMake({ state: 'state-1', verifier: 'v', providerRef: 'frontend:a', providerId: 'Google', redirectUri: 'https://center.example/', urlBack: 'https://center.example/?portal=p', keep: 'local' });
  assert.equal(federatedReturnRead('https://center.example/?code=abc&state=another'), undefined);
  assert.equal(federatedReturnRead('https://center.example/?portal=p'), undefined);
  const data = federatedReturnRead('https://center.example/?code=abc&state=state-1');
  assert.equal(data.type, 'federated');
  assert.equal(data.code, 'abc');
  assert.deepEqual(data.paramList, ['code', 'state', 'error', 'error_description']);
  assert.equal(federatedReturnRead('https://center.example/?error=invalid_request&error_description=x&state=state-1').error, 'invalid_request');
});

test('what a provider answered is taken for the auth provider it was begun for', async () => {
  const pending = { state: 'state-1', verifier: 'v', providerRef: 'frontend:a', providerId: 'Google', redirectUri: 'https://center.example/', urlBack: 'https://center.example/?portal=p', keep: 'local', isRetried: true };
  const map = tabStorageMake(pending);
  assert.equal((await federatedReturnTake({ config: CONFIG, providerRef: 'frontend:other', data: { pending, code: 'abc', error: '', errorDescription: '' } })).code, -3);
  assert.equal(map.has(PENDING_KEY), true);
  // a registration the policy refused: said with the page's own sentence, the person back where they were
  const refused = await federatedReturnTake({ config: CONFIG, providerRef: 'frontend:a', data: { pending, code: '', error: 'invalid_request', errorDescription: 'PreSignUp failed with error signUpRefused:notListed this address may not register here. ' } });
  assert.equal(refused.code, -1);
  assert.deepEqual(refused.data, { notice: { text: 'This address may not register here.', isError: true }, url: 'https://center.example/?portal=p' });
  assert.equal(map.has(PENDING_KEY), false);
  // the person turned back at the provider
  const denied = await federatedReturnTake({ config: CONFIG, providerRef: 'frontend:a', data: { pending, code: '', error: 'access_denied', errorDescription: '' } });
  assert.equal(denied.data.notice.text, 'Signing in with Google was not completed.');
  // the code changed for tokens of the pool, kept with the app client they are of
  const fetchBefore = globalThis.fetch;
  const callList = [];
  globalThis.fetch = async (url, init) => {
    callList.push([url, Object.fromEntries(init.body)]);
    return { ok: true, status: 200, json: async () => ({ access_token: 'a.e30.s', id_token: 'i.e30.s', refresh_token: 'r', expires_in: 3600 }) };
  };
  try {
    const done = await federatedReturnTake({ config: CONFIG, providerRef: 'frontend:a', data: { pending, code: 'abc', error: '', errorDescription: '' } });
    assert.equal(done.code, 0);
    assert.equal(done.data.tokens.clientId, 'client-google');
    assert.equal(done.data.tokens.refreshToken, 'r');
    assert.equal(done.data.keep, 'local');
    assert.equal(done.data.url, 'https://center.example/?portal=p');
    assert.deepEqual(callList, [['https://pool.auth.us-east-1.amazoncognito.com/oauth2/token', { grant_type: 'authorization_code', client_id: 'client-google', code: 'abc', redirect_uri: 'https://center.example/', code_verifier: 'v' }]]);
    assert.equal(sessionIsFederated(CONFIG, done.data.tokens), true);
    assert.equal(sessionIsFederated(CONFIG, { accessToken: 'a.e30.s' }), false);
  } finally {
    globalThis.fetch = fetchBefore;
  }
});
