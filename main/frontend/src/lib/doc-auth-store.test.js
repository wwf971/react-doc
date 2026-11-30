import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DocAuthStore } from '../store/DocAuthStore.ts';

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
