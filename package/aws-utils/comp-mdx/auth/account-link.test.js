import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authKindCognito } from './auth-kind-cognito.js';
import { accountAdminGet, accountAdminPost, accountMeGet, accountMeLinkPost, accountMeNameSet, accountPolicyTake } from './account-api.js';
import { accountLinkApiCreate, accountLinkUrlBuild, identityOfLinkGet, linkCredentialGet, linkReturnRead, linkSessionCheck } from './account-link.js';
import { AuthAccountModel } from './AuthAccountModel.js';

// account links on the page (@react-doc/backend_remote/account-link/doc/README.md#the-page): the
// kind cognito opening a link (the address, POST /link/open, the session and its credential), and
// the owner's side (the link api over POST /me/link/*, the address of a link). The account service
// is a fetch of the test's own, which notes every request.

const CONFIG = { region: 'us-east-1', userPoolId: 'us-east-1_Pool', clientId: 'client-1', accountApiUrl: 'https://account.example.com' };
const PROVIDER = { ref: 'frontend:acc', kindId: 'cognito', status: 'ready', config: CONFIG };
const TOKEN = 'lt_secret_1';
const OPENED = {
  link: { linkId: 'k1', app: 'app-1', permissionList: ['read', 'edit'], permission: 'edit', state: 'active', timeExpire: '20261218_10000000+09', timeExpireMs: Date.now() + 3600000 },
  account: { userId: 'u-owner', userName: 'ada@example.com', name: 'Ada' },
  roleList: ['doc-storage'],
};

// fetch replaced for one test: answerOf(url, init) -> { status?, body }; every request is noted
async function fetchRun(answerOf, run) {
  const before = globalThis.fetch;
  const callList = [];
  globalThis.fetch = async (url, init = {}) => {
    const call = { url: String(url), method: init.method ?? 'GET', headers: init.headers ?? {}, body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined };
    callList.push(call);
    const answer = answerOf(new URL(call.url), call);
    return { status: answer.status ?? 200, ok: (answer.status ?? 200) < 300, json: async () => answer.body };
  };
  try {
    return await run(callList);
  } finally {
    globalThis.fetch = before;
  }
}

test('the address of a link is read by the kind, and its two parameters are its own', () => {
  assert.deepEqual(authKindCognito.returnRead({ url: `https://page.example/app/?auth=cognito.link&token=${TOKEN}&portal=x` }), { type: 'link', paramList: ['auth', 'token'], token: TOKEN });
  assert.deepEqual(linkReturnRead(`https://site.example/abc123/__gate/?key=abc123&auth=cognito.link&token=${TOKEN}`), { type: 'link', paramList: ['auth', 'token'], token: TOKEN });
  // the link of a confirmation email, and an address that carries nothing, are not a link
  assert.equal(authKindCognito.returnRead({ url: 'https://page.example/?auth=cognito.confirm&client=client-1&user=a&code=1' }).type, 'confirm');
  assert.equal(authKindCognito.returnRead({ url: 'https://page.example/?token=x' }), undefined);
  assert.equal(linkReturnRead('not an address'), undefined);
});

test('a link taken asks the account service what it opens, without a credential, and makes a session of the link', async () => {
  await fetchRun(() => ({ body: { code: 0, message: '', data: OPENED } }), async (callList) => {
    const result = await authKindCognito.returnTake({ provider: PROVIDER, data: { type: 'link', token: TOKEN }, authStore: { providerList: [PROVIDER] } });
    assert.equal(result.code, 0);
    assert.deepEqual(callList.map((call) => [call.method, call.url, call.body]), [['POST', 'https://account.example.com/link/open', { token: TOKEN }]]);
    assert.equal('Authorization' in callList[0].headers, false);
    const session = result.data.session;
    assert.equal(session.keep, 'session');
    assert.equal(session.timeExpire, OPENED.link.timeExpireMs);
    assert.deepEqual(session.data, { linkToken: TOKEN, link: OPENED.link, account: OPENED.account, roleList: ['doc-storage'] });
    assert.deepEqual(session.identity, {
      subject: 'link:k1', userId: 'u-owner', userName: 'ada@example.com', name: 'Ada', email: '', roleList: ['doc-storage'],
      link: { linkId: 'k1', permission: 'edit', app: 'app-1', timeExpire: '20261218_10000000+09' },
    });
  });
});

test('a link that opens nothing is said in plain words, by its reason', async () => {
  const textByReason = {
    linkUnknown: 'This link is none: it was removed, or its address is mistyped.',
    linkRevoked: 'This link was revoked by whoever issued it.',
    linkExpired: 'This link has ended.',
    accountDisabled: 'The account of this link is disabled.',
  };
  for (const [reason, text] of Object.entries(textByReason)) {
    await fetchRun(() => ({ body: { code: -7, message: 'refused', data: { reason } } }), async () => {
      const result = await authKindCognito.returnTake({ provider: PROVIDER, data: { type: 'link', token: TOKEN }, authStore: { providerList: [PROVIDER] } });
      assert.equal(result.code, -7);
      assert.deepEqual(result.data, { notice: { text, isError: true } });
      assert.equal(result.data.session, undefined);
    });
  }
  // an address without its token asks nothing
  await fetchRun(() => ({ body: {} }), async (callList) => {
    const result = await authKindCognito.returnTake({ provider: PROVIDER, data: { type: 'link', token: '' }, authStore: { providerList: [PROVIDER] } });
    assert.equal(result.data.notice.text, textByReason.linkUnknown);
    assert.equal(callList.length, 0);
  });
  // an account service that is not reached, and an answer that says no link, sign nobody in
  await fetchRun(() => { throw new Error('offline'); }, async () => {
    const result = await authKindCognito.returnTake({ provider: PROVIDER, data: { type: 'link', token: TOKEN }, authStore: { providerList: [PROVIDER] } });
    assert.equal(result.code, -9);
    assert.equal(result.data.notice.isError, true);
  });
  await fetchRun(() => ({ body: { code: 0, data: { link: {}, account: {} } } }), async () => {
    const result = await authKindCognito.returnTake({ provider: PROVIDER, data: { type: 'link', token: TOKEN }, authStore: { providerList: [PROVIDER] } });
    assert.equal(result.code, -1);
    assert.equal(result.data.session, undefined);
  });
});

test('of several providers, the first whose account service knows the token takes the link', async () => {
  const first = { ...PROVIDER, ref: 'frontend:first', config: { ...CONFIG, accountApiUrl: 'https://first.example.com' } };
  const bare = { ...PROVIDER, ref: 'frontend:bare', config: { ...CONFIG, accountApiUrl: '' } };
  const second = { ...PROVIDER, ref: 'frontend:second', config: { ...CONFIG, accountApiUrl: 'https://second.example.com' } };
  const authStore = { providerList: [first, bare, second] };
  const data = { type: 'link', token: TOKEN };
  await fetchRun((url) => (url.host === 'second.example.com' ? { body: { code: 0, data: OPENED } } : { body: { code: -7, message: 'none', data: { reason: 'linkUnknown' } } }), async (callList) => {
    // its account service does not know the token, and another one is asked after it: not its own
    assert.equal((await authKindCognito.returnTake({ provider: first, data, authStore })).code, -3);
    // a provider without an account service takes no link, and asks nothing
    assert.equal((await authKindCognito.returnTake({ provider: bare, data, authStore })).code, -3);
    assert.equal(callList.length, 1);
    const taken = await authKindCognito.returnTake({ provider: second, data, authStore });
    assert.equal(taken.data.session.identity.subject, 'link:k1');
  });
  // the last one asked says that the link is none
  await fetchRun(() => ({ body: { code: -7, message: 'none', data: { reason: 'linkUnknown' } } }), async () => {
    assert.equal((await authKindCognito.returnTake({ provider: first, data, authStore })).code, -3);
    const last = await authKindCognito.returnTake({ provider: second, data, authStore });
    assert.equal(last.code, -7);
    assert.equal(last.data.notice.text, 'This link is none: it was removed, or its address is mistyped.');
  });
});

test('a session of a link is usable until its link ends by the clock, and its credential is sent to the link door', async () => {
  const timeNow = Date.now();
  const data = { linkToken: TOKEN, link: { ...OPENED.link, timeExpireMs: timeNow + 1000 }, account: OPENED.account, roleList: ['doc-storage'] };
  const check = authKindCognito.sessionCheck({ config: CONFIG, data });
  assert.equal(check.isUsable, true);
  assert.equal(check.timeExpire, timeNow + 1000);
  assert.deepEqual(check.identity, identityOfLinkGet(data));
  assert.deepEqual(await authKindCognito.credentialGet({ config: CONFIG, data }), { code: 0, message: '', data: { token: TOKEN, tokenType: 'Link', pathPrefix: '/l', timeExpire: timeNow + 1000 } });
  // by the clock: the moment its time has passed
  assert.equal(linkSessionCheck(data, timeNow + 999).isUsable, true);
  assert.equal(linkSessionCheck(data, timeNow + 1000).isUsable, false);
  assert.equal(linkCredentialGet(data, timeNow + 999).code, 0);
  assert.deepEqual(linkCredentialGet(data, timeNow + 1000), { code: -7, message: 'the link has ended' });
  const ended = { ...data, link: { ...data.link, timeExpireMs: timeNow - 1 } };
  assert.equal(authKindCognito.sessionCheck({ config: CONFIG, data: ended }).isUsable, false);
  assert.deepEqual(await authKindCognito.credentialGet({ config: CONFIG, data: ended, isFresh: true }), { code: -7, message: 'the link has ended' });
  // a link without end
  const endless = { ...data, link: { ...data.link, timeExpire: null, timeExpireMs: 0, permission: 'read' } };
  assert.equal(linkSessionCheck(endless, timeNow + 1e12).isUsable, true);
  assert.equal(linkCredentialGet(endless, timeNow + 1e12).data.timeExpire, 0);
  assert.deepEqual(identityOfLinkGet(endless).link, { linkId: 'k1', permission: 'read', app: 'app-1', timeExpire: null });
  // a link that says no permission the page knows only reads
  assert.equal(identityOfLinkGet({ ...data, link: { ...data.link, permission: 'admin' } }).link.permission, 'read');
  // a session of tokens is read as before
  assert.equal(authKindCognito.sessionCheck({ config: CONFIG, data: { accessToken: 'a', refreshToken: 'r', timeExpire: 5 } }).isUsable, true);
  assert.equal(authKindCognito.sessionCheck({ config: CONFIG, data: {} }).isUsable, false);
});

test('leaving a link and a sign-up policy ask nothing of anybody', async () => {
  await fetchRun(() => ({ body: {} }), async (callList) => {
    const data = { linkToken: TOKEN, link: OPENED.link, account: OPENED.account, roleList: [] };
    await authKindCognito.signOut({ config: CONFIG, data });
    assert.deepEqual(await authKindCognito.policyTake({ config: CONFIG, data, policy: 'cv' }), { code: -8, message: 'a link takes no policy' });
    assert.equal(callList.length, 0);
  });
});

test('the routes of an account refuse the credential of a link before anything is sent', async () => {
  await fetchRun(() => ({ body: { code: 0, data: {} } }), async (callList) => {
    const credential = { token: TOKEN, tokenType: 'Link', pathPrefix: '/l' };
    const refusedList = await Promise.all([
      accountMeGet(CONFIG, credential),
      accountMeNameSet(CONFIG, credential, 'Eve'),
      accountPolicyTake(CONFIG, credential, 'cv'),
      accountMeLinkPost(CONFIG, credential, 'create', { app: 'app-1' }),
      accountAdminGet(CONFIG, credential, 'user/list'),
      accountAdminPost(CONFIG, credential, 'user/delete', { userId: 'u1' }),
    ]);
    for (const refused of refusedList) assert.deepEqual([refused.code, refused.data], [-8, { reason: 'linkNotAllowed' }]);
    assert.equal(callList.length, 0);
    // the credential of a person signed in, whole or as its token, is sent as before
    await accountMeGet(CONFIG, { token: 'access-1', tokenType: 'Bearer' });
    await accountMeGet(CONFIG, 'access-2');
    assert.deepEqual(callList.map((call) => [call.url, call.headers.Authorization]), [['https://account.example.com/me', 'Bearer access-1'], ['https://account.example.com/me', 'Bearer access-2']]);
  });
});

test('the modes of a provider ask nothing of the account through a link', async () => {
  await fetchRun(() => ({ body: { code: 0, data: {} } }), async (callList) => {
    const credentialAskedList = [];
    const session = { status: 'signedIn', identity: { subject: 'link:k1', roleList: ['account-admin'], link: { linkId: 'k1', permission: 'edit', app: 'app-1', timeExpire: null } } };
    const authStore = {
      providerGet: () => ({ ...PROVIDER, name: 'Account' }),
      sessionGet: () => session,
      sessionRoleHas: () => true,
      credentialGet: async () => { credentialAskedList.push(1); return { code: 0, message: '', data: { token: TOKEN, tokenType: 'Link', pathPrefix: '/l' } }; },
      sessionRefresh: async () => ({ code: 0, message: '' }),
      identitySet: () => {},
    };
    const model = new AuthAccountModel({ authStore, providerRef: PROVIDER.ref });
    model.sessionSync();
    await model.meLoad();
    assert.equal((await model.tokenGet()).code, -8);
    model.passwordOpen();
    model.passwordFieldSet('before', 'old-password');
    model.passwordFieldSet('next', 'new-password');
    model.passwordFieldSet('repeat', 'new-password');
    await model.passwordSubmit();
    assert.equal(model.password.isError, true);
    await model.mfaOpen('session');
    assert.equal(model.mfa.status, 'error');
    // an account admin's console stays closed, whatever roles the account of the link holds
    await model.adminLoad();
    assert.deepEqual([model.admin.status, model.admin.reason], ['refused', 'linkNotAllowed']);
    assert.equal((await model.sessionRenew()).code, -8);
    // the token of the link went nowhere: neither to the user pool nor to the account service
    assert.equal(callList.length, 0);
    assert.equal(credentialAskedList.length, 0);
  });
});

test('the link api of the accounts is the five calls of a public link over the routes of the account signed in', async () => {
  const LINK = { linkId: 'k1', token: TOKEN, key: TOKEN, url: '', target: { app: 'app-1' }, app: 'app-1', permissionList: ['read'], note: '', state: 'active', stateHistory: [], timeExpire: null, timeCreated: 't', timeChanged: 't' };
  const DESCRIBE = { permissionList: [{ id: 'read', label: 'Read only', says: '' }, { id: 'edit', label: 'Read and change', says: '' }], durationSec: { min: 60, max: 100, offerList: [60] }, linkCountMax: 50 };
  const answerByRoute = {
    '/me/link/list': { linkList: [LINK], describe: DESCRIBE },
    '/me/link/create': { link: LINK },
    '/me/link/set': { link: { ...LINK, note: 'for Bo' } },
    '/me/link/revoke': { link: { ...LINK, state: 'revoked' } },
    '/me/link/remove': { linkId: 'k1' },
  };
  await fetchRun((url) => ({ body: { code: 0, message: '', data: answerByRoute[url.pathname] } }), async (callList) => {
    const api = accountLinkApiCreate({ config: CONFIG, app: 'app-1', credentialGet: async () => ({ code: 0, message: '', data: { token: 'access-1', tokenType: 'Bearer' } }) });
    assert.deepEqual(Object.keys(api), ['list', 'create', 'set', 'revoke', 'remove']);
    assert.deepEqual(await api.list({ app: 'app-1' }), { code: 0, message: '', data: { linkList: [LINK], describe: DESCRIBE } });
    assert.deepEqual((await api.create({ target: { app: 'app-1' }, permissionList: ['read'], expire: { durationSec: 60 }, note: '' })).data, LINK);
    assert.equal((await api.set({ linkId: 'k1', note: 'for Bo' })).data.note, 'for Bo');
    assert.equal((await api.revoke({ linkId: 'k1' })).data.state, 'revoked');
    assert.deepEqual((await api.remove({ linkId: 'k1' })).data, { linkId: 'k1' });
    assert.deepEqual(callList.map((call) => [call.method, new URL(call.url).pathname, call.body, call.headers.Authorization]), [
      ['POST', '/me/link/list', { app: 'app-1' }, 'Bearer access-1'],
      ['POST', '/me/link/create', { app: 'app-1', permissionList: ['read'], expire: { durationSec: 60 } }, 'Bearer access-1'],
      // what is not given is not sent: the service keeps it
      ['POST', '/me/link/set', { linkId: 'k1', note: 'for Bo' }, 'Bearer access-1'],
      ['POST', '/me/link/revoke', { linkId: 'k1' }, 'Bearer access-1'],
      ['POST', '/me/link/remove', { linkId: 'k1' }, 'Bearer access-1'],
    ]);
    assert.equal(callList.every((call) => call.url.startsWith('https://account.example.com/me/link/')), true);
  });
  // every failure comes back in the one shape: a refusal of the service, nobody signed in, a network that is gone
  await fetchRun(() => ({ body: { code: -10, message: 'as many links as may be are kept', data: { limit: 'linkCountMax' } } }), async () => {
    const api = accountLinkApiCreate({ config: CONFIG, app: 'app-1', credentialGet: async () => ({ code: 0, message: '', data: { token: 'access-1' } }) });
    assert.deepEqual(await api.create({ target: { app: 'app-1' }, permissionList: ['read'], expire: 'none' }), { code: -10, message: 'as many links as may be are kept', data: { limit: 'linkCountMax' } });
  });
  await fetchRun(() => { throw new Error('offline'); }, async (callList) => {
    const signedOut = accountLinkApiCreate({ config: CONFIG, app: 'app-1', credentialGet: async () => ({ code: -7, message: 'not signed in' }) });
    assert.deepEqual(await signedOut.list({ app: 'app-1' }), { code: -7, message: 'not signed in', data: null });
    assert.equal(callList.length, 0);
    const offline = accountLinkApiCreate({ config: CONFIG, app: 'app-1', credentialGet: async () => ({ code: 0, message: '', data: { token: 'access-1' } }) });
    assert.equal((await offline.list({ app: 'app-1' })).code, -9);
    const broken = accountLinkApiCreate({ config: CONFIG, app: 'app-1', credentialGet: async () => { throw new Error('no layer'); } });
    assert.equal((await broken.revoke({ linkId: 'k1' })).code, -9);
  });
  // a link issues no link: the credential of one is refused here, and nothing is sent
  await fetchRun(() => ({ body: { code: 0, data: {} } }), async (callList) => {
    const api = accountLinkApiCreate({ config: CONFIG, app: 'app-1', credentialGet: async () => ({ code: 0, message: '', data: { token: TOKEN, tokenType: 'Link', pathPrefix: '/l' } }) });
    for (const result of [await api.list({ app: 'app-1' }), await api.create({ target: { app: 'app-1' }, permissionList: ['read'], expire: 'none' }), await api.remove({ linkId: 'k1' })]) assert.equal(result.code, -8);
    assert.equal(callList.length, 0);
  });
  // a provider that names no account service keeps no links
  assert.equal(accountLinkApiCreate({ config: { ...CONFIG, accountApiUrl: '' }, app: 'app-1', credentialGet: async () => ({ code: 0, data: { token: 'a' } }) }), null);
  assert.equal(authKindCognito.linkApiCreate({ config: { ...CONFIG, accountApiUrl: '' }, app: 'app-1', credentialGet: async () => ({ code: 0, data: { token: 'a' } }) }), null);
  assert.deepEqual(Object.keys(authKindCognito.linkApiCreate({ config: CONFIG, app: 'app-1', credentialGet: async () => ({ code: 0, data: { token: 'a' } }) })), ['list', 'create', 'set', 'revoke', 'remove']);
});

test('the address of a link is the page itself, or the way in of the target the page is served as', () => {
  // a page served to anybody: its own path, and no other query
  assert.equal(
    accountLinkUrlBuild({ token: TOKEN, pageUrl: 'https://page.example/docs/index.html?portal=frontend:o1/desk&x=1#top' }),
    `https://page.example/docs/index.html?auth=cognito.link&token=${TOKEN}`,
  );
  assert.equal(accountLinkUrlBuild({ token: TOKEN, pageUrl: 'http://localhost:5173/' }), `http://localhost:5173/?auth=cognito.link&token=${TOKEN}`);
  // a product: its way in, which then opens its entry
  assert.equal(
    accountLinkUrlBuild({ token: TOKEN, pageUrl: 'https://edge.example.com/abc123/?portal=frontend:o1/desk', gate: { key: 'abc123', base: '/abc123/' } }),
    `https://edge.example.com/abc123/__gate/?key=abc123&auth=cognito.link&token=${TOKEN}`,
  );
  // at a name of its own the way in knows its target by its host
  assert.equal(accountLinkUrlBuild({ token: TOKEN, pageUrl: 'https://cv.example.dev/guide/', gate: { key: '', base: '/' } }), `https://cv.example.dev/__gate/?auth=cognito.link&token=${TOKEN}`);
  // what it builds is what the kind reads back
  const built = accountLinkUrlBuild({ token: 'a b&c', pageUrl: 'https://edge.example.com/abc123/', gate: { key: 'abc123', base: '/abc123/' } });
  assert.equal(linkReturnRead(built).token, 'a b&c');
  assert.equal(new URL(built).searchParams.get('key'), 'abc123');
  // the kind builds it of what the address of a link carries: its key where it has one, else its token
  assert.equal(authKindCognito.linkUrlBuild({ config: CONFIG, link: { token: 't-1', key: 'k-1' }, pageUrl: 'https://page.example/', gate: null }), 'https://page.example/?auth=cognito.link&token=k-1');
  assert.equal(authKindCognito.linkUrlBuild({ config: CONFIG, link: { token: 't-1' }, pageUrl: 'https://page.example/', gate: null }), 'https://page.example/?auth=cognito.link&token=t-1');
  // nothing to build an address of
  assert.equal(accountLinkUrlBuild({ token: '', pageUrl: 'https://page.example/' }), '');
  assert.equal(accountLinkUrlBuild({ token: TOKEN, pageUrl: 'nowhere' }), '');
});

test('the links of an app that asks a second code: the refusal is handed on, and the request sent again once passed', async () => {
  let isPassed = false;
  const takenList = [];
  let answer = true;
  await fetchRun((url) => (isPassed || url.pathname.endsWith('/revoke')
    ? { body: { code: 0, message: '', data: { linkList: [], describe: null, link: { linkId: 'k1' } } } }
    : { body: { code: -7, message: 'the app app-1 asks a second factor', data: { reason: 'mfaStepUpRequired', factorList: ['authenticator'], app: 'app-1' } } }), async (callList) => {
    const api = accountLinkApiCreate({
      config: CONFIG, app: 'app-1',
      credentialGet: async () => ({ code: 0, message: '', data: { token: 'access-1', tokenType: 'Bearer' } }),
      levelRefusalTake: async (result) => { takenList.push(result.data.reason); isPassed = answer; return answer; },
    });
    assert.equal((await api.list()).code, 0);
    assert.deepEqual(callList.map((call) => call.url), ['https://account.example.com/me/link/list', 'https://account.example.com/me/link/list']);
    // turned away: the refusal is the answer, sent once
    isPassed = false;
    answer = false;
    const refused = await api.create({ permissionList: ['read'], expire: '7d' });
    assert.equal(refused.code, -7);
    assert.equal(refused.data.reason, 'mfaStepUpRequired');
    assert.equal(callList.filter((call) => call.url.endsWith('/create')).length, 1);
    assert.deepEqual(takenList, ['mfaStepUpRequired', 'mfaStepUpRequired']);
    // revoking asks nothing of the session
    assert.equal((await api.revoke({ linkId: 'k1' })).code, 0);
    assert.equal(takenList.length, 2);
  });
});
