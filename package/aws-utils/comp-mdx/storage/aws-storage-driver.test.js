import assert from 'node:assert/strict';
import { test } from 'node:test';
import { awsStorageDriverCreate } from './aws-storage-driver.js';

// how the page driver of the storage type sends a request: the credential it is handed says the
// word before the token and where the routes are asked (doc/storage-contract.md#requests). The
// storage service is a fetch of the test's own, which notes every request.

const POINT = { id: 'cloud', label: 'Cloud', config: { url: 'https://storage.example.com/', space: 'app-1' } };
const STATUS = { code: 0, data: { service: 'react-doc-storage', clientInstanceHeader: 'X-Client-Instance-Id', apiSetList: ['notify'], limit: { dataInlineMax: 8 } } };

async function fetchRun(answerOf, run) {
  const before = globalThis.fetch;
  const callList = [];
  globalThis.fetch = async (url, init = {}) => {
    const call = { url: String(url), method: init.method ?? 'GET', headers: init.headers ?? {}, body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body };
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

const serviceAnswer = (url) => {
  if (url.pathname === '/status') return { body: STATUS };
  if (url.pathname.endsWith('/data/upload/begin')) return { body: { code: 0, data: { uploadId: 'up1', url: 'https://bucket.example.com/put/up1', method: 'PUT', headerMap: {} } } };
  if (url.host === 'bucket.example.com') return { body: undefined };
  return { body: { code: 0, message: '', data: {} } };
};

test('a person signed in asks the routes themselves, with a bearer token', async () => {
  await fetchRun(serviceAnswer, async (callList) => {
    const driver = awsStorageDriverCreate({ point: POINT, credentialGet: async () => ({ code: 0, message: '', data: { token: 'access-1', tokenType: 'Bearer' } }), clientInstanceIdGet: () => 'page-1' });
    await driver.partitionList();
    await driver.recordSet({ partitionId: 'p1', key: 'a' });
    const [read, write] = callList.filter((call) => !call.url.endsWith('/status'));
    assert.deepEqual([read.url, read.headers.Authorization, read.headers['X-Client-Instance-Id']], ['https://storage.example.com/partition/list?space=app-1', 'Bearer access-1', 'page-1']);
    assert.deepEqual([write.url, write.headers.Authorization, write.body], ['https://storage.example.com/record/set', 'Bearer access-1', { space: 'app-1', partitionId: 'p1', key: 'a' }]);
    // a credential that says no token type is a bearer token, as before
    const bare = awsStorageDriverCreate({ point: POINT, credentialGet: async () => ({ code: 0, message: '', data: { token: 'access-2' } }) });
    await bare.accountGet();
    assert.deepEqual([callList.at(-1).url, callList.at(-1).headers.Authorization], ['https://storage.example.com/account', 'Bearer access-2']);
  });
});

test('the credential of a link is sent as Link to the link door, for every request the driver makes', async () => {
  await fetchRun(serviceAnswer, async (callList) => {
    const driver = awsStorageDriverCreate({ point: POINT, credentialGet: async () => ({ code: 0, message: '', data: { token: 'lt_1', tokenType: 'Link', pathPrefix: '/l' } }), clientInstanceIdGet: () => 'page-1' });
    await driver.partitionGet({ partitionId: 'p1' });
    await driver.itemGetList({ partitionId: 'p1', requestList: [] });
    await driver.itemCreate({ partitionId: 'p1', text: 'a text longer than what goes inline', contentType: 'text/plain' });
    const serviceCallList = callList.filter((call) => call.url.startsWith('https://storage.example.com'));
    // what anybody is answered is asked where it is, without a credential
    const statusList = serviceCallList.filter((call) => call.url.endsWith('/status'));
    assert.deepEqual([...new Set(statusList.map((call) => call.url))], ['https://storage.example.com/status']);
    assert.equal(statusList.every((call) => call.headers.Authorization === undefined), true);
    const askedList = serviceCallList.filter((call) => !call.url.endsWith('/status'));
    assert.deepEqual(askedList.map((call) => `${call.method} ${new URL(call.url).pathname}`), [
      'GET /l/partition/get', 'POST /l/item/get/list', 'POST /l/data/upload/begin', 'POST /l/item/create',
    ]);
    assert.equal(askedList.every((call) => call.headers.Authorization === 'Link lt_1' && call.headers['X-Client-Instance-Id'] === 'page-1'), true);
    // the bytes of a large version go to the address the service names, which takes no credential
    const put = callList.find((call) => call.url.startsWith('https://bucket.example.com'));
    assert.deepEqual([put.method, put.headers.Authorization], ['PUT', undefined]);
  });
});

test('the ticket of the notification channel is asked through the door of the credential', async () => {
  await fetchRun((url) => (url.pathname === '/status' ? { body: STATUS } : { body: { code: -8, message: 'no', data: { reason: 'linkNotAllowed' } } }), async (callList) => {
    const driver = awsStorageDriverCreate({ point: POINT, credentialGet: async () => ({ code: 0, message: '', data: { token: 'lt_1', tokenType: 'Link', pathPrefix: '/l' } }) });
    // no websocket in the test: the channel asks its ticket, is refused, and waits
    const stateList = [];
    const channel = driver.notifyOpen({ onNotification: () => {}, onStateChange: (state) => stateList.push(state.status) });
    for (let round = 0; round < 20 && !callList.some((call) => call.url.includes('/notify/ticket')); round += 1) await new Promise((resolve) => setTimeout(resolve, 1));
    channel.close();
    const ticket = callList.find((call) => call.url.includes('/notify/ticket'));
    assert.deepEqual([ticket.url, ticket.method, ticket.headers.Authorization, ticket.body], ['https://storage.example.com/l/notify/ticket', 'POST', 'Link lt_1', { space: 'app-1' }]);
  });
});

test('nobody to ask as: the answer of the auth layer, and nothing is sent', async () => {
  await fetchRun(serviceAnswer, async (callList) => {
    const driver = awsStorageDriverCreate({ point: POINT, credentialGet: async () => ({ code: -7, message: 'The link works no more' }) });
    assert.deepEqual(await driver.partitionList(), { code: -7, data: null, message: 'The link works no more' });
    assert.equal(callList.length, 0);
  });
});

test('a storage service that says it opens no door for links is not sent the token of one', async () => {
  const statusDoorOff = { code: 0, data: { ...STATUS.data, link: { isLinkDoorOn: false, pathPrefix: '/l' } } };
  await fetchRun((url) => (url.pathname === '/status' ? { body: statusDoorOff } : { body: { code: 0, data: {} } }), async (callList) => {
    const driver = awsStorageDriverCreate({ point: POINT, credentialGet: async () => ({ code: 0, message: '', data: { token: 'lt_1', tokenType: 'Link', pathPrefix: '/l' } }) });
    assert.deepEqual(await driver.partitionList(), { code: -8, data: { reason: 'linkDoorOff' }, message: 'the storage service of Cloud takes no links' });
    assert.deepEqual(callList.map((call) => new URL(call.url).pathname), ['/status']);
    // a person signed in is asked as ever there
    const person = awsStorageDriverCreate({ point: POINT, credentialGet: async () => ({ code: 0, message: '', data: { token: 'access-1' } }) });
    assert.equal((await person.partitionList()).code, 0);
    assert.equal(new URL(callList.at(-1).url).pathname, '/partition/list');
  });
});

