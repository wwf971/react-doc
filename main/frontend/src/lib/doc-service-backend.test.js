import assert from 'node:assert/strict';
import { test } from 'node:test';
import { observable, runInAction } from 'mobx';
import { DocServiceStore } from '../store/DocServiceStore.ts';
import {
  serviceBackendIdOfTargetGet, serviceBackendStateBuild, serviceBackendStateOfAnswerGet, serviceRequireStateBuild,
} from './doc-service-backend.js';

// the service backends a doc page declares and what it relies on
// (doc_page_impl_service_dashboard.md#service-backends-of-a-page): the pure part, then the store
// over a driver of the test's own. nothing here reaches a network.

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const settle = async () => {
  for (let index = 0; index < 6; index++) await tick();
};

const TEMPLATE = { templateId: 't1', name: 'livestream', kind: 'app', usage: { isAllowed: true, instanceCount: 0, instanceCountMax: 3 } };
const instanceMake = (serviceId, name = 'Channel') => ({ serviceId, name, status: 'ready', isEnabled: true, template: { templateId: 't1', name: 'livestream', versionId: 'v1' } });
const backendMake = (id, patch = {}) => ({ id, label: id, state: serviceBackendStateBuild(patch) });

// ---------- the pure part ----------

test('a requirement is met by an instance, asks for the first one, or says why the backend cannot tell', () => {
  const require = { template: 'livestream', backend: 'cloud' };
  assert.equal(serviceRequireStateBuild(require, []).status, 'backendMissing');
  assert.equal(serviceRequireStateBuild(require, [backendMake('other', { status: 'up' })]).status, 'backendMissing');
  assert.equal(serviceRequireStateBuild(require, [backendMake('cloud')]).status, 'loading');
  assert.equal(serviceRequireStateBuild(require, [backendMake('cloud', { status: 'signedOut', message: 'sign in to Account' })]).message, 'sign in to Account');
  assert.equal(serviceRequireStateBuild(require, [backendMake('cloud', { status: 'refused', reason: 'roleRequired' })]).status, 'refused');
  assert.equal(serviceRequireStateBuild(require, [backendMake('cloud', { status: 'typeMissing' })]).status, 'down');
  assert.equal(serviceRequireStateBuild(require, [backendMake('cloud', { status: 'up' })]).status, 'templateMissing');
  const noInstance = serviceRequireStateBuild(require, [backendMake('cloud', { status: 'up', templateList: [TEMPLATE] })]);
  assert.deepEqual([noInstance.status, noInstance.backendId, noInstance.templateId], ['noInstance', 'cloud', 't1']);
  const notAllowed = serviceRequireStateBuild(require, [backendMake('cloud', { status: 'up', templateList: [{ ...TEMPLATE, usage: { isAllowed: false } }] })]);
  assert.equal(notAllowed.status, 'notAllowed');
  const met = serviceRequireStateBuild(require, [backendMake('cloud', { status: 'up', templateList: [TEMPLATE], instanceList: [instanceMake('s1'), { serviceId: 's9', template: { name: 'other' } }] })]);
  assert.deepEqual([met.status, met.backendId, met.instanceList.map((instance) => instance.serviceId)], ['met', 'cloud', ['s1']]);
  // an instance made of a template that is gone still meets it
  assert.equal(serviceRequireStateBuild(require, [backendMake('cloud', { status: 'up', instanceList: [instanceMake('s1')] })]).status, 'met');
});

test('a requirement that names no backend is looked for at every backend, in their order', () => {
  const require = { template: 'livestream', backend: '' };
  const local = backendMake('local', { status: 'up' });
  const cloud = backendMake('cloud', { status: 'up', templateList: [TEMPLATE], instanceList: [instanceMake('s1')] });
  assert.equal(serviceRequireStateBuild(require, [local, cloud]).backendId, 'cloud');
  // the first that holds an instance
  const localMet = backendMake('local', { status: 'up', instanceList: [instanceMake('s0')] });
  assert.equal(serviceRequireStateBuild(require, [localMet, cloud]).backendId, 'local');
  // one that has the template says more than one that lacks it
  const cloudEmpty = backendMake('cloud', { status: 'up', templateList: [TEMPLATE] });
  assert.deepEqual([serviceRequireStateBuild(require, [local, cloudEmpty]).status, serviceRequireStateBuild(require, [local, cloudEmpty]).backendId], ['noInstance', 'cloud']);
  // a backend that cannot say decides before "no such template" of another
  assert.equal(serviceRequireStateBuild(require, [local, backendMake('cloud', { status: 'signedOut' })]).status, 'signedOut');
  assert.equal(serviceRequireStateBuild(require, [local]).status, 'templateMissing');
});

test('what a failed answer says of a backend', () => {
  assert.equal(serviceBackendStateOfAnswerGet({ code: -7, message: 'no token' }).status, 'signedOut');
  assert.deepEqual(serviceBackendStateOfAnswerGet({ code: -7, message: 'again', data: { reason: 'mfaSignInRequired' } }), { status: 'refused', code: -7, reason: 'mfaSignInRequired', message: 'again' });
  assert.equal(serviceBackendStateOfAnswerGet({ code: -8, data: { reason: 'roleRequired' } }).reason, 'roleRequired');
  assert.equal(serviceBackendStateOfAnswerGet({ code: -9, message: 'not reached' }).status, 'down');
});

test('a target goes to the backend it names, the one that holds it, or the one a requirement resolved to', () => {
  const cloud = backendMake('cloud', { status: 'up', templateList: [TEMPLATE], instanceList: [instanceMake('s1')] });
  const second = backendMake('second', { status: 'up' });
  const input = (patch = {}) => ({ backendList: [cloud, second], requireList: [], local: { isPresent: true, instanceList: [], templateList: [] }, ...patch });
  assert.equal(serviceBackendIdOfTargetGet({ serviceId: 's1' }, input()).backendId, 'cloud');
  assert.equal(serviceBackendIdOfTargetGet({ serviceId: 'unknown' }, input()).backendId, 'local');
  assert.equal(serviceBackendIdOfTargetGet({ serviceId: 'unknown', backendId: 'second' }, input()).backendId, 'second');
  assert.equal(serviceBackendIdOfTargetGet({ serviceId: 's1', backendId: 'nope' }, input()).backendId, '');
  assert.equal(serviceBackendIdOfTargetGet({ infra: 'sqlite' }, input()).backendId, 'local');
  assert.equal(serviceBackendIdOfTargetGet({ templateId: 't1' }, input()).backendId, 'cloud');
  assert.equal(serviceBackendIdOfTargetGet({ templateId: 'local-one' }, input()).backendId, 'local');
  assert.equal(serviceBackendIdOfTargetGet({ templateName: 'livestream' }, input()).backendId, 'cloud');
  assert.equal(serviceBackendIdOfTargetGet({ templateName: 'livestream' }, input({ requireList: [{ template: 'livestream', backend: 'second', state: { backendId: '' } }] })).backendId, 'second');
  assert.equal(serviceBackendIdOfTargetGet({ templateName: 'livestream' }, input({ requireList: [{ template: 'livestream', backend: '', state: { backendId: 'cloud' } }] })).backendId, 'cloud');
  // a page without a backend of its own (a build): the one backend it declares, or a reason
  const build = { backendList: [cloud], requireList: [], local: { isPresent: false, instanceList: [], templateList: [] } };
  assert.equal(serviceBackendIdOfTargetGet({ serviceId: 'unknown' }, build).backendId, 'cloud');
  assert.match(serviceBackendIdOfTargetGet({ serviceId: 'unknown' }, { ...build, backendList: [cloud, second] }).message, /no service backend of the page lists the instance unknown/);
  assert.match(serviceBackendIdOfTargetGet({ infra: 'sqlite' }, { ...build, backendList: [] }).message, /the page has no service backend/);
});

// ---------- the store over a driver of the test ----------

// an auth layer of one provider: signedIn is switched by the test
function authStoreMake({ isSignedIn = true, roleList = ['user'] } = {}) {
  const state = observable({ isSignedIn, roleList, timeSignedIn: 1 });
  const callList = [];
  return {
    state,
    callList,
    signIn: (roleListNext = roleList) => runInAction(() => {
      state.isSignedIn = true;
      state.roleList = roleListNext;
      state.timeSignedIn += 1;
    }),
    signOut: () => runInAction(() => {
      state.isSignedIn = false;
    }),
    providerGet: (ref) => (ref === 'frontend:acc' ? { status: 'ready', name: 'Account', message: '' } : { status: 'missing', name: '', message: `${ref} is no frontend object of this page` }),
    sessionGet: () => ({ status: state.isSignedIn ? 'signedIn' : 'signedOut', identity: { subject: 'u1', roleList: state.roleList }, timeSignedIn: state.timeSignedIn }),
    sessionIsPending: () => false,
    credentialGet: async (ref, options) => {
      callList.push({ ref, ...options });
      return state.isSignedIn ? { code: 0, message: '', data: { token: `token-${state.roleList.join('+')}${options.isFresh ? '-fresh' : ''}` } } : { code: -7, message: 'not signed in' };
    },
  };
}

// a backend of the test: its registry in memory, served to a session holding the role "user"
function driverMake() {
  const server = { templateList: [TEMPLATE], instanceList: [], callList: [], isReachable: true, roleServed: 'user' };
  const driver = {
    configProblemGet: (config) => (typeof config.url === 'string' && config.url.startsWith('https://') ? '' : 'url is the https address of the backend'),
    clientCreate: ({ backend, credentialGet, clientInstanceIdGet }) => {
      const request = async (name, args, run) => {
        server.callList.push({ name, args, backendId: backend.id });
        if (!server.isReachable) return { code: -9, message: 'not reached', data: null };
        const credential = credentialGet ? await credentialGet() : { code: 0, data: { token: '' } };
        if (credential.code !== 0) return { code: credential.code, message: credential.message, data: null };
        if (!credential.data.token.includes(server.roleServed)) return { code: -8, message: 'the account holds no role this asks for', data: { reason: 'roleRequired' } };
        return { code: 0, message: '', data: run() };
      };
      return {
        clientInstanceIdGet,
        statusGet: async () => (server.isReachable ? { code: 0, message: '', data: { service: 'test', auth: { kind: 'test' } } } : { code: -9, message: 'not reached', data: null }),
        registryGet: () => request('registryGet', {}, () => ({ account: { userId: 'u1', userName: 'ada' }, templateList: server.templateList, instanceList: [...server.instanceList], infraList: [], status: {} })),
        instanceCreate: (input) => request('instanceCreate', input, () => {
          const instance = instanceMake(`s${server.instanceList.length + 1}`, input.name || `Livestream ${server.instanceList.length + 1}`);
          server.instanceList.push(instance);
          return { instance };
        }),
        instanceUpdate: (input) => request('instanceUpdate', input, () => {
          const instance = server.instanceList.find((one) => one.serviceId === input.serviceId);
          Object.assign(instance, input.name ? { name: input.name } : {});
          return { instance };
        }),
        instanceEnableSet: (serviceId, isEnabled) => request('instanceEnableSet', { serviceId, isEnabled }, () => {
          const instance = server.instanceList.find((one) => one.serviceId === serviceId);
          Object.assign(instance, { isEnabled, status: isEnabled ? 'ready' : 'disabled' });
          return { instance };
        }),
        instanceDelete: (serviceId) => request('instanceDelete', { serviceId }, () => {
          server.instanceList = server.instanceList.filter((one) => one.serviceId !== serviceId);
          return { serviceId };
        }),
        instanceResolve: (target) => request('instanceResolve', target, () => ({ instance: server.instanceList[0] })),
        apiCall: (target, api, params) => request('apiCall', { target, api, params }, () => ({ echo: params })),
        jobGet: (serviceId, jobId) => request('jobGet', { serviceId, jobId }, () => ({ job: { serviceId, jobId, status: 'done' } })),
      };
    },
  };
  return { server, driver };
}

function storeMake({ backendList, requireList = [], authStore = authStoreMake(), typeList } = {}) {
  const { server, driver } = driverMake();
  const sourceStore = observable({
    docPageAliasMain: 'page',
    docPageList: [{ alias: 'page' }],
    configDoc: { serviceDeclared: { typeList: [], backendList, requireList, problemList: [] } },
  }, {}, { deep: false });
  const store = new DocServiceStore({ sourceStore });
  store.backendSetup({ authStore, typeList: typeList ?? [{ id: 'test.subsystem', label: 'Test subsystem', description: '', driver }] });
  store.init();
  return { store, server, authStore, sourceStore };
}

const CLOUD = { id: 'cloud', type: 'test.subsystem', label: 'Cloud', config: { url: 'https://subsystem.example' }, auth: { provider: 'frontend:acc' }, docPageAlias: 'page' };
const REQUIRE = { template: 'livestream', backend: 'cloud', isRequired: true, note: '', docPageAlias: 'page' };

test('a page that declares nothing has no backend list, and the local backend is as before', async () => {
  const { store } = storeMake({ backendList: [] });
  await settle();
  assert.equal(store.isBackendDeclared, false);
  assert.deepEqual(store.backendList, []);
  assert.deepEqual(store.requireList, []);
  assert.equal(store.backendStatus, 'none');
  const result = await store.apiCall({ serviceId: 'x' }, 'list', {});
  assert.equal(result.code, -1);
  store.dispose();
});

test('a declared backend is asked at start, and a requirement resolves against its registry', async () => {
  const { store, server } = storeMake({ backendList: [CLOUD], requireList: [REQUIRE] });
  assert.equal(store.backendGet('cloud').state.status, 'loading');
  await settle();
  const backend = store.backendGet('cloud');
  assert.equal(backend.state.status, 'up');
  assert.equal(backend.state.account.userName, 'ada');
  assert.equal(backend.state.info.service, 'test');
  assert.deepEqual(backend.state.templateList.map((template) => template.name), ['livestream']);
  assert.equal(store.requireGet('livestream').state.status, 'noInstance');
  assert.equal(store.requireGet('nothing'), undefined);

  // made at once at that backend, then the backend asked again
  const created = await store.instanceCreate({ backendId: 'cloud', templateName: 'livestream' });
  assert.equal(created.code, 0);
  assert.equal(created.data.instance.name, 'Livestream 1');
  assert.deepEqual(server.callList.find((call) => call.name === 'instanceCreate').args, { templateName: 'livestream' });
  assert.deepEqual(store.backendGet('cloud').state.instanceList.map((instance) => instance.serviceId), ['s1']);
  const require = store.requireGet('livestream');
  assert.deepEqual([require.state.status, require.state.backendId, require.state.instanceList.length], ['met', 'cloud', 1]);

  // a call by the instance, by the template of the requirement, and a job go to that backend
  const called = await store.apiCall({ serviceId: 's1' }, 'channelGet', { a: 1 });
  assert.deepEqual(called, { code: 0, data: { echo: { a: 1 } }, message: '' });
  assert.deepEqual(server.callList.at(-1), { name: 'apiCall', args: { target: { serviceId: 's1' }, api: 'channelGet', params: { a: 1 } }, backendId: 'cloud' });
  await store.apiCall({ templateName: 'livestream', backendId: 'cloud' }, 'channelGet', undefined);
  assert.deepEqual(server.callList.at(-1).args, { target: { templateName: 'livestream' }, api: 'channelGet', params: {} });
  assert.equal((await store.jobGet('s1', 'j1')).data.job.status, 'done');
  assert.equal((await store.instanceResolve({ templateName: 'livestream' })).data.instance.serviceId, 's1');

  // the writes of an instance find its backend by the instance
  assert.equal((await store.instanceUpdate({ serviceId: 's1', name: 'Morning' })).code, 0);
  assert.equal(store.backendGet('cloud').state.instanceList[0].name, 'Morning');
  assert.equal((await store.instanceEnableSet('s1', false)).code, 0);
  assert.equal(store.backendGet('cloud').state.instanceList[0].status, 'disabled');
  assert.equal((await store.instanceDelete('s1')).code, 0);
  assert.deepEqual(store.backendGet('cloud').state.instanceList, []);
  assert.equal(store.requireGet('livestream').state.status, 'noInstance');
  // an instance of the local backend is not changed through the store
  assert.equal((await store.instanceUpdate({ serviceId: 'local-one', name: 'x' })).code, -1);
  store.dispose();
});

test('signed out, signed in, refused for want of a role: the backend follows the session, asked again only then', async () => {
  const authStore = authStoreMake({ isSignedIn: false });
  const { store, server } = storeMake({ backendList: [CLOUD], requireList: [REQUIRE], authStore });
  await settle();
  assert.equal(store.backendGet('cloud').state.status, 'signedOut');
  assert.match(store.backendGet('cloud').state.message, /sign in to Account to reach Cloud/);
  assert.equal(store.backendGet('cloud').state.info.service, 'test', 'what the backend says of itself is known before anyone signs in');
  assert.equal(store.requireGet('livestream').state.status, 'signedOut');
  assert.equal(server.callList.filter((call) => call.name === 'registryGet').length, 0);

  authStore.signIn();
  await settle();
  assert.equal(store.backendGet('cloud').state.status, 'up');
  const registryCount = server.callList.filter((call) => call.name === 'registryGet').length;
  await settle();
  assert.equal(server.callList.filter((call) => call.name === 'registryGet').length, registryCount, 'nothing is asked on a timer');

  // a role the backend asks for: refused, after one more try with a credential made anew
  server.roleServed = 'manage';
  authStore.callList.length = 0;
  await store.backendRefresh('cloud');
  const refused = store.backendGet('cloud').state;
  assert.deepEqual([refused.status, refused.code, refused.reason], ['refused', -8, 'roleRequired']);
  assert.deepEqual(authStore.callList.map((call) => Boolean(call.isFresh)), [false, true]);
  assert.deepEqual(authStore.callList[0].consumer, { kind: 'serviceBackend', id: 'cloud', label: 'Cloud' });
  assert.equal(store.requireGet('livestream').state.status, 'refused');
  // the account is given the role: its session changes, and the backend is asked again by itself
  authStore.signIn(['user', 'manage']);
  await settle();
  assert.equal(store.backendGet('cloud').state.status, 'up');

  authStore.signOut();
  await settle();
  assert.equal(store.backendGet('cloud').state.status, 'signedOut');
  assert.deepEqual(store.backendGet('cloud').state.instanceList, []);

  // not reached
  authStore.signIn(['user', 'manage']);
  server.isReachable = false;
  await store.backendRefresh('cloud');
  assert.deepEqual([store.backendGet('cloud').state.status, store.backendGet('cloud').state.code], ['down', -9]);
  assert.equal(store.requireGet('livestream').state.status, 'down');
  store.dispose();
});

test('a backend asked again while it is being asked is asked once more: what it shows is never older than the last ask', async () => {
  const { store, server } = storeMake({ backendList: [CLOUD] });
  await settle();
  // an ask in flight, then something changes and it is asked again at once
  const first = store.backendRefresh('cloud');
  server.instanceList.push(instanceMake('s7'));
  const second = store.backendRefresh('cloud');
  assert.equal(first, second, 'one request at a time');
  await first;
  assert.deepEqual(store.backendGet('cloud').state.instanceList.map((instance) => instance.serviceId), ['s7']);
  assert.equal(store.isBackendRefreshing, false);
  store.dispose();
});

test('a session that is still being read keeps the backend waiting, and it is asked once the session is known', async () => {
  const authStore = authStoreMake({ isSignedIn: true });
  // pending until the first read of the session is over, as the auth layer reads what the browser kept
  const pending = observable.box(true);
  authStore.sessionIsPending = () => pending.get();
  const { store } = storeMake({ backendList: [CLOUD], authStore });
  assert.equal(store.backendGet('cloud').state.status, 'loading');
  // known within the same turn as the first ask
  runInAction(() => pending.set(false));
  await settle();
  assert.equal(store.backendGet('cloud').state.status, 'up');
  store.dispose();
});

test('a backend of a type no package brings, of a config that does not read, of an auth provider that is none', async () => {
  const { store } = storeMake({
    backendList: [
      { ...CLOUD, id: 'no-type', type: 'gone.subsystem' },
      { ...CLOUD, id: 'no-url', config: {} },
      { ...CLOUD, id: 'no-provider', auth: { provider: 'frontend:none' } },
    ],
    requireList: [{ ...REQUIRE, backend: 'no-type' }, { ...REQUIRE, template: 'queue', backend: 'nowhere' }],
  });
  await settle();
  assert.equal(store.backendGet('no-type').state.status, 'typeMissing');
  assert.match(store.backendGet('no-type').state.message, /no service backend type gone\.subsystem/);
  assert.equal(store.backendGet('no-url').state.status, 'configInvalid');
  assert.match(store.backendGet('no-url').state.message, /url is the https address/);
  assert.equal(store.backendGet('no-provider').state.status, 'configInvalid');
  assert.match(store.backendGet('no-provider').state.message, /frontend:none is no frontend object/);
  assert.equal(store.requireGet('livestream').state.status, 'down');
  assert.equal(store.requireGet('queue').state.status, 'backendMissing');
  assert.equal((await store.apiCall({ serviceId: 's1', backendId: 'no-type' }, 'x', {})).code, -1);
  assert.equal((await store.apiCall({ serviceId: 's1', backendId: 'nowhere' }, 'x', {})).code, -3);
  store.dispose();
});

test('the declaration changing (a doc page mounted, its file edited) asks the new backend, and forgets one that is gone', async () => {
  const { store, sourceStore } = storeMake({ backendList: [CLOUD] });
  await settle();
  assert.deepEqual(store.backendList.map((backend) => [backend.id, backend.state.status]), [['cloud', 'up']]);
  runInAction(() => {
    sourceStore.configDoc = { serviceDeclared: { typeList: [], backendList: [{ ...CLOUD, id: 'second', label: 'Second' }], requireList: [], problemList: [] } };
  });
  await settle();
  assert.deepEqual(store.backendList.map((backend) => [backend.id, backend.state.status]), [['second', 'up']]);
  assert.equal(store.backendStateById.has('cloud'), false);
  store.dispose();
});

test('any component calls a service by naming its target; a dashboard event without a dashboard is still refused', async () => {
  const { store, server } = storeMake({ backendList: [CLOUD], requireList: [REQUIRE] });
  await settle();
  await store.instanceCreate({ backendId: 'cloud', templateName: 'livestream', name: 'One' });
  const source = { compId: 'LivestreamPortal' };
  const called = await store.eventHandle({ type: 'serviceApiCallRequest', data: { target: { templateName: 'livestream' }, api: 'channelGet', params: { x: 1 } }, source });
  assert.equal(called.code, 0);
  assert.deepEqual(server.callList.at(-1).args, { target: { templateName: 'livestream' }, api: 'channelGet', params: { x: 1 } });
  const resolved = await store.eventHandle({ type: 'serviceResolveRequest', data: { target: { serviceId: 's1' } }, source });
  assert.equal(resolved.data.instance.serviceId, 's1');
  const job = await store.eventHandle({ type: 'serviceJobGetRequest', data: { serviceId: 's1', jobId: 'j1' }, source });
  assert.equal(job.data.job.jobId, 'j1');
  // without a target and without a dashboard there is nothing to call
  assert.equal((await store.eventHandle({ type: 'serviceApiCallRequest', data: { api: 'channelGet' }, source })).code, -1);
  assert.equal((await store.eventHandle({ type: 'serviceApiCallRequest', data: { target: 'livestream', api: 'x' }, source })).code, -1);
  assert.equal((await store.eventHandle({ type: 'serviceJobGetRequest', data: { jobId: 'j1' }, source })).code, -1);
  // the bind and the state of a dashboard stay a dashboard's
  assert.match((await store.eventHandle({ type: 'dashboardStateSetRequest', data: { state: {} }, source })).message, /not a service dashboard/);
  // an event of another layer is not this store's
  assert.equal(await store.eventHandle({ type: 'assetCreateRequest', data: {}, source }), undefined);
  store.dispose();
});
