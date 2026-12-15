import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DocAuthStore, authLinkRefusalRead, authLinkRefusalTextGet, authLinkRefusalWordGet } from '../store/DocAuthStore.ts';

// the auth layer over a kind of the test's own: what a kind is asked when a person comes back to
// the page (doc_page_impl_auth.md#coming-back-to-the-page), and the intent a sign-in form opens with

const TYPE_ID = 'test.auth';
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

function storesMake(idList = ['a']) {
  return {
    objectStore: {},
    objectFrontendStore: {
      declList: idList.map((id) => ({ id })),
      objectGet: (ref) => {
        const id = String(ref).replace(/^frontend:/, '');
        if (!idList.includes(id)) return { status: 'missing', message: '' };
        return { status: 'found', id, ref: `frontend:${id}`, name: `Account ${id}`, description: '', typeId: TYPE_ID, docPageAlias: 'page', metadata: { auth: { pool: id } } };
      },
    },
  };
}

function kindMake(patch = {}) {
  const modelList = [];
  const kind = {
    id: 'test', label: 'Test', description: '', typeId: TYPE_ID,
    kind: {
      configRead: (metadataAuth) => ({ config: { ...metadataAuth }, message: '' }),
      sessionCheck: () => ({ isUsable: false }),
      credentialGet: async ({ data }) => ({ code: 0, message: '', data: { token: data.token, tokenType: 'Bearer', timeExpire: 0 } }),
      signOut: async () => {},
      signInModelCreate: (input) => {
        const model = { intent: input.intent, notice: input.notice };
        modelList.push(model);
        return model;
      },
      SignInComp: () => null,
      ...patch,
    },
  };
  return { kind, modelList };
}

test('a page that opened with nothing for a kind takes nothing', () => {
  const { kind } = kindMake({ returnRead: () => undefined });
  const store = new DocAuthStore(storesMake(), { kindList: [kind], url: 'https://page.example/?doc=x' });
  assert.equal(store.returnState.status, 'idle');
  assert.equal(store.returnPending, undefined);
});

test('what an address carries for a kind is taken by the provider it is for, once', async () => {
  const takenList = [];
  const { kind, modelList } = kindMake({
    returnRead: ({ url }) => (new URL(url).searchParams.get('auth') === 'test.confirm' ? { paramList: ['auth', 'pool'], pool: new URL(url).searchParams.get('pool') } : undefined),
    returnTake: async ({ provider, data }) => {
      takenList.push(provider.ref);
      if (provider.config.pool !== data.pool) return { code: -3, message: 'not mine' };
      return { code: 0, message: '', data: { notice: { text: 'Your address is confirmed: sign in.', field: { userName: 'ada@example.com' } } } };
    },
  });
  const store = new DocAuthStore(storesMake(['a', 'b']), { kindList: [kind], url: 'https://page.example/?auth=test.confirm&pool=b' });
  await tick();
  await tick();
  assert.deepEqual(takenList, ['frontend:a', 'frontend:b']);
  assert.deepEqual(store.returnState, { status: 'done', kindId: 'test', providerRef: 'frontend:b', message: '' });
  // no sign-in form stands in the page: the dialog opened with what is left to say
  assert.equal(store.dialog?.providerRef, 'frontend:b');
  assert.equal(modelList.length, 1);
  assert.equal(modelList[0].notice.text, 'Your address is confirmed: sign in.');
  assert.equal(store.noticeByRef.size, 0);
  store.dialogClose();
});

test('a form standing in the page says what a return left, and no dialog opens over it', async () => {
  const { kind } = kindMake({
    returnRead: () => ({ paramList: [] }),
    returnTake: async () => ({ code: -1, message: 'This address may not register here.' }),
  });
  const store = new DocAuthStore(storesMake(), { kindList: [kind], url: 'https://page.example/?x=1' });
  const unmount = store.panelMount('frontend:a');
  await tick();
  await tick();
  assert.equal(store.returnState.status, 'failed');
  assert.equal(store.dialog, undefined);
  assert.deepEqual(store.noticeTake('frontend:a'), { text: 'This address may not register here.', isError: true });
  assert.equal(store.noticeTake('frontend:a'), undefined);
  unmount();
});

test('a return that signs the person in makes the session of the provider', async () => {
  const { kind } = kindMake({
    returnRead: () => ({ paramList: [] }),
    returnTake: async () => ({ code: 0, message: '', data: { session: { data: { token: 't-1' }, identity: { subject: 's-1', roleList: ['doc-page-user'] }, timeExpire: 0, keep: 'memory' } } }),
  });
  const store = new DocAuthStore(storesMake(), { kindList: [kind], url: 'https://page.example/?x=1' });
  await tick();
  await tick();
  assert.equal(store.isSignedIn('frontend:a'), true);
  assert.equal(store.sessionRoleHas('frontend:a', 'doc-page-user'), true);
  assert.equal(store.dialog, undefined);
  assert.equal((await store.credentialGet('frontend:a', { consumer: { kind: 'test', id: 't', label: 'Test' } })).data.token, 't-1');
});

test('a sign-in form opens for what it was asked for', () => {
  const { kind, modelList } = kindMake();
  const store = new DocAuthStore(storesMake(), { kindList: [kind], url: 'https://page.example/' });
  void store.signInOpen('frontend:a', { intent: 'signUp' });
  assert.equal(store.dialog.model.intent, 'signUp');
  store.dialogClose();
  assert.equal(store.signInModelCreate('frontend:a').intent, 'signIn');
  assert.equal(store.signInModelCreate('frontend:missing'), undefined);
  assert.equal(modelList.length, 2);
});

test('a place says the sign-up policy its form registers under, and whether anybody registers there', () => {
  const kind = kindMake().kind;
  const seenList = [];
  kind.kind.signInModelCreate = (input) => {
    seenList.push({ intent: input.intent, policy: input.policy, isSignUpOffered: input.isSignUpOffered });
    return {};
  };
  const store = new DocAuthStore(storesMake(), { kindList: [kind], url: 'https://page.example/' });
  store.signInModelCreate('frontend:a');
  store.signInModelCreate('frontend:a', { intent: 'signUp', policy: 'cv' });
  store.signInModelCreate('frontend:a', { isSignUpOffered: false });
  assert.deepEqual(seenList, [
    { intent: 'signIn', policy: '', isSignUpOffered: true },
    { intent: 'signUp', policy: 'cv', isSignUpOffered: true },
    { intent: 'signIn', policy: '', isSignUpOffered: false },
  ]);
});

// a browser storage of the test's own, in the place of the two the layer keeps sessions in
function storageFake() {
  const valueByKey = new Map();
  return {
    valueByKey,
    getItem: (key) => (valueByKey.has(key) ? valueByKey.get(key) : null),
    setItem: (key, value) => { valueByKey.set(key, String(value)); },
    removeItem: (key) => { valueByKey.delete(key); },
    key: (index) => [...valueByKey.keys()][index] ?? null,
    get length() { return valueByKey.size; },
  };
}

test('two providers of one identity provider hold one session in a browser', async () => {
  const before = { local: globalThis.localStorage, session: globalThis.sessionStorage };
  const session = storageFake();
  Object.defineProperty(globalThis, 'sessionStorage', { value: session, configurable: true });
  Object.defineProperty(globalThis, 'localStorage', { value: storageFake(), configurable: true });
  try {
    // the two objects a and b name the same pool; c another one
    const poolById = { a: 'pool-1', b: 'pool-1', c: 'pool-2' };
    const patch = {
      configRead: (metadataAuth) => ({ config: { pool: poolById[metadataAuth.pool] }, message: '' }),
      sessionCheck: ({ data }) => ({ isUsable: Boolean(data?.token), identity: { subject: data?.subject ?? '' } }),
      sessionKeyGet: ({ config }) => config.pool,
    };
    // the way in: a person signs in to the provider a
    const gate = new DocAuthStore(storesMake(['a']), { kindList: [kindMake(patch).kind], url: 'https://site.example/k1/__gate/' });
    gate.signInDone('frontend:a', { data: { token: 't-1', subject: 's-1' }, identity: { subject: 's-1' }, keep: 'session' });
    assert.deepEqual([...session.valueByKey.keys()], ['react-doc.auth.session:test:pool-1']);
    // the page behind it: another doc page, another object of the same pool
    const page = new DocAuthStore(storesMake(['b', 'c']), { kindList: [kindMake(patch).kind], url: 'https://site.example/k1/' });
    page.sessionGet('frontend:b');
    page.sessionGet('frontend:c');
    await tick();
    assert.equal(page.isSignedIn('frontend:b'), true);
    assert.equal(page.sessionGet('frontend:b').identity.subject, 's-1');
    assert.equal(page.isSignedIn('frontend:c'), false);
    // signing out there ends the one session
    await page.signOut('frontend:b');
    assert.equal(session.valueByKey.size, 0);
    // a session kept by its provider object, as before this was so, is still found, and kept anew by what it is of
    session.setItem('react-doc.auth.session:frontend:a', JSON.stringify({ kindId: 'test', data: { token: 't-0', subject: 's-0' }, identity: { subject: 's-0' } }));
    const later = new DocAuthStore(storesMake(['a']), { kindList: [kindMake(patch).kind], url: 'https://site.example/k1/' });
    later.sessionGet('frontend:a');
    await tick();
    assert.equal(later.sessionGet('frontend:a').identity.subject, 's-0');
    later.identitySet('frontend:a', { name: 'Ada' });
    assert.deepEqual([...session.valueByKey.keys()], ['react-doc.auth.session:test:pool-1']);
  } finally {
    Object.defineProperty(globalThis, 'sessionStorage', { value: before.session, configurable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: before.local, configurable: true });
  }
});

test('an account signed in takes what a sign-up policy gives, and its credential is made anew', async () => {
  const callList = [];
  const patch = {
    sessionCheck: () => ({ isUsable: false }),
    credentialGet: async ({ data, isFresh }) => {
      callList.push(isFresh ? 'fresh' : 'credential');
      return { code: 0, message: '', data: { token: data.token, tokenType: 'Bearer', timeExpire: 0 } };
    },
    policyTake: async ({ data, policy }) => {
      callList.push(`take ${policy} as ${data.token}`);
      return policy === 'cv' ? { code: 0, message: '', data: { roleGivenList: ['product-cv'] } } : { code: -8, message: 'this address may not register here', data: { reason: 'signUpRefused' } };
    },
  };
  const store = new DocAuthStore(storesMake(), { kindList: [kindMake(patch).kind], url: 'https://page.example/' });
  assert.equal((await store.policyTake('frontend:a', 'cv')).code, -7);
  store.signInDone('frontend:a', { data: { token: 't-1' }, identity: { subject: 's-1' }, keep: 'memory' });
  assert.deepEqual((await store.policyTake('frontend:a', 'cv')).data, { roleGivenList: ['product-cv'] });
  assert.deepEqual(callList, ['credential', 'take cv as t-1', 'fresh']);
  callList.length = 0;
  assert.equal((await store.policyTake('frontend:a', 'beta')).code, -8);
  assert.equal(callList.includes('fresh'), false);
  const plain = new DocAuthStore(storesMake(), { kindList: [kindMake().kind], url: 'https://page.example/' });
  plain.signInDone('frontend:a', { data: { token: 't-1' }, identity: { subject: 's-1' }, keep: 'memory' });
  assert.equal((await plain.policyTake('frontend:a', 'cv')).code, -3);
});

// ---------- a session of a link (doc_page_impl_auth.md#a-session-of-a-link) ----------

const CONSUMER = { kind: 'test', id: 't', label: 'Test' };

// the two storages of a browser replaced for one test; `local` is shared by its tabs, `session` is one tab's
async function storageRun(run) {
  const before = { local: globalThis.localStorage, session: globalThis.sessionStorage };
  const local = storageFake();
  const tabSet = (session) => Object.defineProperty(globalThis, 'sessionStorage', { value: session, configurable: true });
  Object.defineProperty(globalThis, 'localStorage', { value: local, configurable: true });
  tabSet(storageFake());
  try {
    await run({ local, tabSet, tabNew: () => { const session = storageFake(); tabSet(session); return session; } });
  } finally {
    Object.defineProperty(globalThis, 'sessionStorage', { value: before.session, configurable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: before.local, configurable: true });
  }
}

// a kind whose accounts issue links: a session of tokens is { token, subject }, one of a link
// { linkToken, linkId, permission, timeExpireMs }, opened by ?auth=test.link&token=…
function kindLinkMake(patch = {}) {
  const identityOfLink = (data) => ({ subject: `link:${data.linkId}`, userId: 'u-owner', userName: 'owner', name: 'Owner', roleList: ['doc-storage'], link: { linkId: data.linkId, permission: data.permission, app: 'app-1', timeExpire: null } });
  const callList = [];
  const { kind } = kindMake({
    sessionKeyGet: () => 'pool-1',
    sessionCheck: ({ data }) => {
      if (data?.linkToken) return { isUsable: !(data.timeExpireMs > 0 && data.timeExpireMs <= Date.now()), identity: identityOfLink(data), timeExpire: data.timeExpireMs || 0 };
      return { isUsable: Boolean(data?.token), identity: { subject: data?.subject ?? '' } };
    },
    credentialGet: async ({ data }) => {
      callList.push('credential');
      if (data.linkToken) {
        if (data.timeExpireMs > 0 && data.timeExpireMs <= Date.now()) return { code: -7, message: 'the link has ended' };
        return { code: 0, message: '', data: { token: data.linkToken, tokenType: 'Link', pathPrefix: '/l', timeExpire: 0 } };
      }
      return { code: 0, message: '', data: { token: data.token, tokenType: 'Bearer', timeExpire: 0 } };
    },
    signOut: async ({ data }) => { callList.push(`signOut ${data.linkToken ?? data.token}`); },
    policyTake: async () => { callList.push('policyTake'); return { code: 0, message: '', data: {} }; },
    returnRead: ({ url }) => {
      const query = new URL(url).searchParams;
      return query.get('auth') === 'test.link' ? { type: 'link', paramList: ['auth', 'token'], token: query.get('token') } : undefined;
    },
    returnTake: async ({ data }) => {
      const [, permission, expire] = data.token.split('.');
      if (permission === 'gone') return { code: -7, message: 'This link was revoked by whoever issued it.', data: { notice: { text: 'This link was revoked by whoever issued it.', isError: true } } };
      const sessionData = { linkToken: data.token, linkId: 'k1', permission, timeExpireMs: Number(expire) || 0 };
      // the kind says 'local': a session of a link is kept by the tab all the same
      return { code: 0, message: '', data: { session: { data: sessionData, identity: identityOfLink(sessionData), timeExpire: sessionData.timeExpireMs, keep: 'local' } } };
    },
    linkApiCreate: ({ config, credentialGet, app }) => (config.pool === 'no-service' ? null : { app, list: async () => credentialGet() }),
    linkUrlBuild: ({ link, pageUrl, gate }) => `${gate ? `gate:${gate.key}` : new URL(pageUrl).pathname}?token=${link.key ?? link.token}`,
    ...patch,
  });
  return { kind, callList };
}

const KEY_PERSON = 'react-doc.auth.session:test:pool-1';
const KEY_LINK = `${KEY_PERSON}:link`;
const storeOpen = (kind, url = 'https://page.example/app/') => new DocAuthStore(storesMake(), { kindList: [kind], url });
const linkOpen = async (kind, token) => {
  const store = storeOpen(kind, `https://page.example/app/?auth=test.link&token=${token}`);
  await tick();
  await tick();
  return store;
};

test('what the person may do is said of every state: nobody, a person signed in, a link that reads, a link that changes', async () => {
  await storageRun(async ({ tabNew }) => {
    const { kind } = kindLinkMake();
    const nobody = storeOpen(kind);
    assert.equal(nobody.sessionAccessGet('frontend:a'), 'none');
    assert.equal(nobody.sessionLinkGet('frontend:a'), null);
    nobody.signInDone('frontend:a', { data: { token: 't-1', subject: 's-1' }, identity: { subject: 's-1' }, keep: 'memory' });
    assert.equal(nobody.sessionAccessGet('frontend:a'), 'full');
    assert.equal(nobody.sessionLinkGet('frontend:a'), null);
    tabNew();
    const read = await linkOpen(kind, 'lt.read');
    assert.equal(read.sessionAccessGet('frontend:a'), 'read');
    assert.deepEqual(read.sessionLinkGet('frontend:a'), { linkId: 'k1', permission: 'read', app: 'app-1', timeExpire: null });
    assert.equal(read.sessionGet('frontend:a').identity.name, 'Owner');
    tabNew();
    const edit = await linkOpen(kind, 'lt.edit');
    assert.equal(edit.sessionAccessGet('frontend:a'), 'edit');
    assert.equal(edit.sessionRoleHas('frontend:a', 'doc-storage'), true);
    // a link that ended says nothing may be done
    edit.linkRefusalTake('frontend:a', { code: -7, data: { reason: 'linkRevoked' } });
    assert.equal(edit.sessionAccessGet('frontend:a'), 'none');
    assert.equal(edit.sessionLinkGet('frontend:a'), null);
  });
});

test('a session of a link is kept by the tab alone, and leaves the person signed in in the browser as they are', async () => {
  await storageRun(async ({ local, tabNew }) => {
    const { kind, callList } = kindLinkMake();
    // a person signed in, kept by the browser
    const person = storeOpen(kind);
    person.signInDone('frontend:a', { data: { token: 't-person', subject: 's-1' }, identity: { subject: 's-1', name: 'Ada' }, keep: 'local' });
    const keptPerson = local.getItem(KEY_PERSON);
    assert.ok(keptPerson.includes('t-person'));
    // another tab of the same browser opens a link
    const tab = tabNew();
    const store = await linkOpen(kind, 'lt-secret.read');
    assert.equal(store.sessionGet('frontend:a').identity.subject, 'link:k1');
    assert.equal(store.sessionGet('frontend:a').keep, 'session');
    // (a) written in the tab only, under a name of its own
    assert.deepEqual([...tab.valueByKey.keys()], [KEY_LINK]);
    // (d) nothing of it where another tab reads; the person is kept as before
    assert.deepEqual([...local.valueByKey.keys()], [KEY_PERSON]);
    assert.equal(local.getItem(KEY_PERSON), keptPerson);
    assert.equal(JSON.stringify([...local.valueByKey.values()]).includes('lt-secret'), false);
    // what a backend tells of the account, and a credential asked, write the tab only too
    store.identitySet('frontend:a', { email: 'owner@example.com' });
    const credential = await store.credentialGet('frontend:a', { consumer: CONSUMER });
    assert.deepEqual(credential.data, { token: 'lt-secret.read', tokenType: 'Link', pathPrefix: '/l', timeExpire: 0 });
    assert.equal(JSON.stringify([...local.valueByKey.values()]).includes('lt-secret'), false);
    assert.equal(local.getItem(KEY_PERSON), keptPerson);
    // (b) the tab loaded again holds the link, in preference to the person the browser keeps
    const again = storeOpen(kind);
    again.sessionGet('frontend:a');
    await tick();
    assert.equal(again.sessionGet('frontend:a').identity.subject, 'link:k1');
    assert.equal(again.sessionGet('frontend:a').identity.email, 'owner@example.com');
    assert.equal(again.sessionAccessGet('frontend:a'), 'read');
    // a tab that never opened the link is the person
    tabNew();
    const other = storeOpen(kind);
    other.sessionGet('frontend:a');
    await tick();
    assert.equal(other.sessionGet('frontend:a').identity.subject, 's-1');
    assert.equal(other.sessionAccessGet('frontend:a'), 'full');
    assert.equal(callList.some((one) => one.startsWith('signOut')), false);
  });
});

test('leaving a link forgets it in the tab, and the tab is whoever was signed in before', async () => {
  await storageRun(async ({ local }) => {
    const { kind, callList } = kindLinkMake();
    storeOpen(kind).signInDone('frontend:a', { data: { token: 't-person', subject: 's-1' }, identity: { subject: 's-1', name: 'Ada' }, keep: 'local' });
    const store = await linkOpen(kind, 'lt.edit');
    const endedList = [];
    store.sessionEndListen((ref) => endedList.push(ref));
    assert.equal(store.sessionAccessGet('frontend:a'), 'edit');
    // (c) Leave: only the link goes, nothing is asked of the identity provider
    await store.signOut('frontend:a');
    assert.equal(globalThis.sessionStorage.getItem(KEY_LINK), null);
    assert.ok(local.getItem(KEY_PERSON).includes('t-person'));
    assert.equal(store.sessionGet('frontend:a').identity.subject, 's-1');
    assert.equal(store.sessionAccessGet('frontend:a'), 'full');
    assert.equal((await store.credentialGet('frontend:a', { consumer: CONSUMER })).data.token, 't-person');
    assert.equal(callList.some((one) => one.startsWith('signOut')), false);
    // what consumers kept of the account of the link goes
    assert.deepEqual(endedList, ['frontend:a']);
    // with nobody signed in before, the tab is nobody
    await store.signOut('frontend:a');
    assert.equal(local.getItem(KEY_PERSON), null);
    const alone = await linkOpen(kind, 'lt.read');
    await alone.signOut('frontend:a');
    assert.equal(alone.sessionAccessGet('frontend:a'), 'none');
    assert.equal(globalThis.sessionStorage.length, 0);
  });
});

test('a person signed in for the page alone is who the tab is again after a link', async () => {
  await storageRun(async () => {
    const { kind } = kindLinkMake();
    const store = storeOpen(kind);
    store.signInDone('frontend:a', { data: { token: 't-memory', subject: 's-1' }, identity: { subject: 's-1' }, keep: 'memory' });
    store.signInDone('frontend:a', { data: { linkToken: 'lt', linkId: 'k1', permission: 'read' }, identity: { subject: 'link:k1', link: { linkId: 'k1', permission: 'read', app: 'app-1', timeExpire: null } }, keep: 'local' });
    assert.equal(store.sessionAccessGet('frontend:a'), 'read');
    assert.equal(globalThis.localStorage.length, 0);
    await store.signOut('frontend:a');
    assert.equal(store.sessionGet('frontend:a').identity.subject, 's-1');
    assert.equal((await store.credentialGet('frontend:a', { consumer: CONSUMER })).data.token, 't-memory');
    // a person signing in where a link is used takes the tab: the link is left
    store.signInDone('frontend:a', { data: { linkToken: 'lt', linkId: 'k1', permission: 'read' }, identity: { subject: 'link:k1', link: { linkId: 'k1', permission: 'read', app: 'app-1', timeExpire: null } } });
    assert.ok(globalThis.sessionStorage.getItem(KEY_LINK));
    store.signInDone('frontend:a', { data: { token: 't-2', subject: 's-2' }, identity: { subject: 's-2' }, keep: 'session' });
    assert.equal(globalThis.sessionStorage.getItem(KEY_LINK), null);
    assert.ok(globalThis.sessionStorage.getItem(KEY_PERSON).includes('t-2'));
    assert.equal(store.sessionAccessGet('frontend:a'), 'full');
  });
});

test('a link a backend refuses as revoked or ended ends its session: the page says that the link works no more', async () => {
  await storageRun(async ({ local }) => {
    const { kind } = kindLinkMake();
    storeOpen(kind).signInDone('frontend:a', { data: { token: 't-person', subject: 's-1' }, identity: { subject: 's-1' }, keep: 'local' });
    const store = await linkOpen(kind, 'lt.edit');
    const endedList = [];
    store.sessionEndListen((ref) => endedList.push(ref));
    // a refusal that is not about the link itself ends nothing
    assert.equal(store.linkRefusalTake('frontend:a', { code: -8, data: { reason: 'linkReadOnly' } }), false);
    assert.equal(store.linkRefusalTake('frontend:a', { code: -7, data: { reason: 'mfaSignInRequired' } }), false);
    assert.equal(store.linkRefusalTake('frontend:a', { code: -7 }), false);
    assert.equal(store.sessionAccessGet('frontend:a'), 'edit');
    assert.equal(store.linkRefusalTake('frontend:a', { code: -7, message: 'revoked', data: { reason: 'linkRevoked' } }), true);
    const session = store.sessionGet('frontend:a');
    assert.deepEqual([session.status, session.message, session.data], ['expired', 'The link works no more', undefined]);
    assert.equal(globalThis.sessionStorage.getItem(KEY_LINK), null);
    assert.ok(local.getItem(KEY_PERSON));
    assert.deepEqual(endedList, ['frontend:a']);
    assert.deepEqual(await store.credentialGet('frontend:a', { consumer: CONSUMER }), { code: -7, message: 'The link works no more' });
    // the same answer again, and one for a person signed in, change nothing
    assert.equal(store.linkRefusalTake('frontend:a', { code: -7, data: { reason: 'linkRevoked' } }), false);
    // asked to sign in, the tab is first whoever was signed in before the link: no dialog opens
    assert.equal(await store.signInOpen('frontend:a'), true);
    assert.equal(store.dialog, undefined);
    assert.equal(store.sessionGet('frontend:a').identity.subject, 's-1');
    assert.equal(store.linkRefusalTake('frontend:a', { code: -7, data: { reason: 'linkRevoked' } }), false);
    assert.equal(store.sessionAccessGet('frontend:a'), 'full');
  });
});

test('a link past its end by the clock ends at the next credential asked, and is not read back by a tab', async () => {
  await storageRun(async () => {
    const { kind } = kindLinkMake();
    const store = await linkOpen(kind, `lt.read.${Date.now() + 40}`);
    assert.equal((await store.credentialGet('frontend:a', { consumer: CONSUMER })).code, 0);
    const kept = globalThis.sessionStorage.getItem(KEY_LINK);
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.deepEqual(await store.credentialGet('frontend:a', { consumer: CONSUMER }), { code: -7, message: 'The link works no more' });
    assert.equal(store.sessionGet('frontend:a').status, 'expired');
    assert.equal(store.sessionAccessGet('frontend:a'), 'none');
    assert.equal(globalThis.sessionStorage.getItem(KEY_LINK), null);
    // what a tab still kept of a link that ended meanwhile is dropped when it is read
    globalThis.sessionStorage.setItem(KEY_LINK, kept);
    const again = storeOpen(kind);
    again.sessionGet('frontend:a');
    await tick();
    assert.equal(again.sessionAccessGet('frontend:a'), 'none');
    assert.equal(globalThis.sessionStorage.getItem(KEY_LINK), null);
  });
});

test('a link that opens nothing leaves a notice in words, and nobody is signed in by it', async () => {
  await storageRun(async () => {
    const { kind } = kindLinkMake();
    const store = await linkOpen(kind, 'lt.gone');
    assert.equal(store.returnState.status, 'failed');
    assert.equal(store.sessionAccessGet('frontend:a'), 'none');
    assert.equal(globalThis.sessionStorage.length, 0);
    // no form stands in the page: the dialog says it, with the sign-in below
    assert.equal(store.dialog.model.notice.text, 'This link was revoked by whoever issued it.');
    store.dialogClose();
  });
});

test('nothing of the account itself is taken through a link: no policy, no link of its own', async () => {
  await storageRun(async () => {
    const { kind, callList } = kindLinkMake();
    const store = await linkOpen(kind, 'lt.edit');
    assert.deepEqual(await store.policyTake('frontend:a', 'cv'), { code: -8, message: 'a link takes no policy' });
    assert.equal(callList.includes('policyTake'), false);
    assert.equal(store.linkApiGet('frontend:a', 'app-1'), null);
  });
});

test('the link api of a provider is handed to a person signed in, bound to their session and to one app', async () => {
  await storageRun(async () => {
    const { kind } = kindLinkMake();
    const store = storeOpen(kind);
    // nobody signed in: none to hand
    assert.equal(store.linkApiGet('frontend:a', 'app-1'), null);
    store.signInDone('frontend:a', { data: { token: 't-1', subject: 's-1' }, identity: { subject: 's-1' }, keep: 'memory' });
    const api = store.linkApiGet('frontend:a', 'app-1');
    assert.equal(api.app, 'app-1');
    // the same one while the same person asks for the same app
    assert.equal(store.linkApiGet('frontend:a', 'app-1'), api);
    assert.notEqual(store.linkApiGet('frontend:a', 'app-2'), api);
    assert.deepEqual((await api.list()).data, { token: 't-1', tokenType: 'Bearer', timeExpire: 0 });
    assert.deepEqual(store.consumerListGet('frontend:a').map((one) => one.id), ['auth.link']);
    // the tab becomes a link: the api handed out before asks no credential of it
    store.signInDone('frontend:a', { data: { linkToken: 'lt', linkId: 'k1', permission: 'edit' }, identity: { subject: 'link:k1', link: { linkId: 'k1', permission: 'edit', app: 'app-1', timeExpire: null } } });
    assert.deepEqual(await api.list(), { code: -8, message: 'a link issues no link' });
    assert.equal(store.linkApiGet('frontend:a', 'app-1'), null);
    // a provider that names nothing keeping links, a kind that brings none, no such provider
    const bare = new DocAuthStore(storesMake(), { kindList: [kindMake().kind], url: 'https://page.example/' });
    bare.signInDone('frontend:a', { data: { token: 't-1' }, identity: { subject: 's-1' }, keep: 'memory' });
    assert.equal(bare.linkApiGet('frontend:a', 'app-1'), null);
    assert.equal(store.linkApiGet('frontend:missing', 'app-1'), null);
    const { kind: kindNoService } = kindLinkMake({ configRead: () => ({ config: { pool: 'no-service' }, message: '' }) });
    const noService = storeOpen(kindNoService);
    noService.signInDone('frontend:a', { data: { token: 't-1', subject: 's-1' }, identity: { subject: 's-1' }, keep: 'memory' });
    assert.equal(noService.linkApiGet('frontend:a', 'app-1'), null);
  });
});

test('the address of a link is built by the kind of its provider, from where the page is opened', async () => {
  await storageRun(async () => {
    const { kind } = kindLinkMake();
    const store = storeOpen(kind);
    assert.equal(store.linkUrlBuild('frontend:a', { token: 'lt-1' }, { pageUrl: 'https://page.example/app/index.html?x=1' }), '/app/index.html?token=lt-1');
    assert.equal(store.linkUrlBuild('frontend:a', { token: 'lt-1', key: 'k-1' }, { pageUrl: 'https://page.example/abc123/', gate: { key: 'abc123', base: '/abc123/' } }), 'gate:abc123?token=k-1');
    assert.equal(store.linkUrlBuild('frontend:a', undefined, { pageUrl: 'https://page.example/' }), '');
    assert.equal(store.linkUrlBuild('frontend:missing', { token: 'lt-1' }, { pageUrl: 'https://page.example/' }), '');
    const bare = new DocAuthStore(storesMake(), { kindList: [kindMake().kind], url: 'https://page.example/' });
    assert.equal(bare.linkUrlBuild('frontend:a', { token: 'lt-1' }, { pageUrl: 'https://page.example/' }), '');
  });
});

test('what a link is refused with is said in words, by its reason', () => {
  // the link is over (-7), or one request of it is refused (-8)
  const reasonList = ['linkUnknown', 'linkRevoked', 'linkExpired', 'accountDisabled', 'linkReadOnly', 'linkNotAllowed', 'groupRequired', 'linkMfaRequired', 'linkDoorOff'];
  for (const reason of reasonList) {
    const word = authLinkRefusalWordGet({ data: { reason } });
    assert.match(word, /^[A-Z].*\.$/, reason);
    assert.equal(authLinkRefusalTextGet({ code: -8, message: 'said by the backend', data: { reason } }), word);
  }
  // a refusal that says no reason of a link: what the backend said, else that the link works no more
  assert.equal(authLinkRefusalWordGet({ data: { reason: 'notInAudience' } }), '');
  assert.equal(authLinkRefusalTextGet({ code: -8, message: 'not let in', data: { reason: 'notInAudience' } }), 'not let in');
  assert.equal(authLinkRefusalTextGet({ code: -7 }), 'The link works no more');
  assert.equal(authLinkRefusalTextGet(undefined), 'The link works no more');
  // an answer read for the page: its message in those words, the rest of it as it was
  assert.deepEqual(authLinkRefusalRead({ code: -8, message: 'x', data: { reason: 'linkReadOnly' } }), { code: -8, message: 'This link only reads.', data: { reason: 'linkReadOnly' } });
  assert.deepEqual(authLinkRefusalRead({ code: -7, message: 'x', data: { reason: 'linkRevoked' } }), { code: -7, message: 'This link was revoked by whoever issued it.', data: { reason: 'linkRevoked' } });
  // what a link does not open keeps what the backend named
  assert.equal(authLinkRefusalRead({ code: -8, message: 'the space notes is of another app', data: { reason: 'linkNotAllowed' } }).message, 'This link does not open that: it opens one app of its account, and nothing else of it. (the space notes is of another app)');
  assert.equal(authLinkRefusalRead({ code: -8, message: '', data: { reason: 'linkNotAllowed' } }).message, 'This link does not open that: it opens one app of its account, and nothing else of it.');
  // an answer that is no such refusal is the same object
  for (const answer of [{ code: 0, message: '', data: { reason: 'linkReadOnly' } }, { code: -8, message: 'locked', data: { reason: 'itemLocked' } }, { code: -3, message: 'none', data: { reason: 'linkUnknown' } }, { code: -8, message: 'bare' }]) {
    assert.equal(authLinkRefusalRead(answer), answer);
  }
});


// ---------- a second factor asked of a session (doc_page_impl_auth.md#a-second-factor-asked-of-a-session) ----------

const REFUSAL_STEP_UP = { code: -7, message: 'enter a code', data: { reason: 'mfaStepUpRequired', factorList: ['authenticator'], way: 'password', isAuthenticatorSet: true, app: 'cv' } };

function stepUpStoreMake() {
  const stepUpList = [];
  const { kind } = kindMake({
    stepUpModelCreate: (input) => {
      const model = { refusal: input.refusal, reason: input.reason, title: 'Enter a second code' };
      stepUpList.push(model);
      return model;
    },
    StepUpComp: () => null,
  });
  const store = new DocAuthStore(storesMake(), { kindList: [kind], url: 'https://page.example/' });
  store.signInDone('frontend:a', { data: { token: 't-1' }, identity: { subject: 's-1', userId: 'u-1' }, keep: 'memory' });
  return { store, stepUpList };
}

test('a refusal of the level opens the step-up of the kind, and the requests refused meanwhile wait for it', async () => {
  const { store, stepUpList } = stepUpStoreMake();
  const first = store.levelRefusalTake('frontend:a', REFUSAL_STEP_UP);
  const second = store.levelRefusalTake('frontend:a', { ...REFUSAL_STEP_UP, data: { ...REFUSAL_STEP_UP.data, app: 'map-styles' } });
  assert.equal(stepUpList.length, 1);
  assert.equal(store.stepUp.providerRef, 'frontend:a');
  assert.equal(store.stepUp.refusal.reason, 'mfaStepUpRequired');
  assert.equal(store.stepUp.refusal.app, 'cv');
  store.stepUpDone('frontend:a');
  assert.deepEqual(await Promise.all([first, second]), [true, true]);
  assert.equal(store.stepUp, undefined);
});

test('what is no refusal of the level, and a session of a link, are never stepped up', async () => {
  const { store, stepUpList } = stepUpStoreMake();
  assert.equal(await store.levelRefusalTake('frontend:a', { code: -8, data: { reason: 'roleRequired' } }), false);
  assert.equal(await store.levelRefusalTake('frontend:a', { code: -8, data: { reason: 'linkMfaRequired' } }), false);
  assert.equal(await store.levelRefusalTake('frontend:missing', REFUSAL_STEP_UP), false);
  store.signInDone('frontend:a', { data: { linkToken: 'l-1' }, identity: { subject: 's-1', link: { linkId: 'k1', permission: 'read', app: 'cv', timeExpire: null } } });
  assert.equal(await store.levelRefusalTake('frontend:a', REFUSAL_STEP_UP), false);
  assert.equal(stepUpList.length, 0);
});

test('a step-up turned away is not asked again of the session, unless the person asks it', async () => {
  const { store, stepUpList } = stepUpStoreMake();
  const first = store.levelRefusalTake('frontend:a', REFUSAL_STEP_UP);
  store.stepUpClose();
  assert.equal(await first, false);
  // the same refusal again (a page reading in the background): nothing opens
  assert.equal(await store.levelRefusalTake('frontend:a', REFUSAL_STEP_UP), false);
  assert.equal(stepUpList.length, 1);
  // another refusal is asked
  const other = store.levelRefusalTake('frontend:a', { code: -8, data: { reason: 'mfaSetupRequired', factorList: ['authenticator'] } });
  assert.equal(stepUpList.length, 2);
  store.stepUpClose();
  assert.equal(await other, false);
  // the person asks it (a button where the refusal is said)
  const asked = store.levelRefusalTake('frontend:a', REFUSAL_STEP_UP, { isAsked: true, reason: 'Removing it asks its code first.' });
  assert.equal(stepUpList.length, 3);
  assert.equal(stepUpList[2].reason, 'Removing it asks its code first.');
  assert.equal(store.stepUp.reason, 'Removing it asks its code first.');
  store.stepUpDone('frontend:a');
  assert.equal(await asked, true);
});

test('a session made anew by a step-up keeps the person, and a session of another person is not taken', async () => {
  const { store } = stepUpStoreMake();
  const before = store.sessionGet('frontend:a');
  assert.equal(store.sessionReplace('frontend:a', { data: { token: 't-2' }, identity: { subject: 's-1', name: 'Ada' }, timeExpire: 99 }), true);
  const after = store.sessionGet('frontend:a');
  assert.equal(after.data.token, 't-2');
  assert.equal(after.identity.userId, 'u-1');
  assert.equal(after.identity.name, 'Ada');
  assert.equal(after.timeExpire, 99);
  assert.ok(after.timeSignedIn >= before.timeSignedIn);
  assert.equal((await store.credentialGet('frontend:a', { consumer: { kind: 'test', id: 't', label: 'Test' } })).data.token, 't-2');
  assert.equal(store.sessionReplace('frontend:a', { data: { token: 't-3' }, identity: { subject: 's-other' } }), false);
  assert.equal(store.sessionGet('frontend:a').data.token, 't-2');
  // signing out ends what was asked of the session
  const pending = store.levelRefusalTake('frontend:a', REFUSAL_STEP_UP);
  await store.signOut('frontend:a');
  assert.equal(await pending, false);
  assert.equal(store.stepUp, undefined);
});

test('the ways a place lets a person in by are handed to the sign-in form', () => {
  const kind = kindMake().kind;
  const seenList = [];
  kind.kind.signInModelCreate = (input) => {
    seenList.push(input.wayList);
    return {};
  };
  const store = new DocAuthStore(storesMake(), { kindList: [kind], url: 'https://page.example/' });
  void store.signInOpen('frontend:a', { wayList: ['password', 'google'] });
  store.dialogClose();
  store.signInModelCreate('frontend:a');
  assert.deepEqual(seenList, [['password', 'google'], []]);
});
