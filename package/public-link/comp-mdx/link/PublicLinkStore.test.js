import assert from 'node:assert/strict';
import { test } from 'node:test';
import { autorun } from 'mobx';
import { publicLinkApiMemoryCreate } from './public-link-api-memory.js';
import { PublicLinkStore } from './PublicLinkStore.js';

const T0 = Date.UTC(2026, 11, 4, 1, 0, 0); // 2026-12-04 10:00 +09
const PERMISSION_LIST = [{ id: 'read', label: 'Read', says: 'it is shown' }, { id: 'write', label: 'Write', says: 'it is also changed' }];
const target = { documentId: 'd1' };

// a store over the in-memory api, both on a clock the test moves
function storeCreate({ apiOption = {}, storeOption = {} } = {}) {
	const clock = { now: T0 };
	let count = 0;
	const api = publicLinkApiMemoryCreate({
		permissionList: PERMISSION_LIST, timeNowGet: () => clock.now, timeZone: '+09', idMake: () => `id${count += 1}`, tokenMake: () => `token${count}`, ...apiOption,
	});
	const store = new PublicLinkStore({ api, target, urlBuild: (link) => `https://example.org/open?link=${link.key ?? link.token}`, timeNowGet: () => clock.now, ...storeOption });
	return { api, store, clock };
}

test('the links of the target are read, the newest first, with what a link may be', async (t) => {
	const { api, store, clock } = storeCreate();
	t.after(() => store.dispose());
	assert.equal(store.status, 'idle');
	assert.equal(store.describe, null);
	await api.create({ target, permissionList: ['read'], expire: 'none', note: 'first' });
	clock.now += 1000;
	await api.create({ target: { documentId: 'other' }, permissionList: ['read'], expire: 'none' });
	clock.now += 1000;
	await api.create({ target, permissionList: ['read', 'write'], expire: { durationSec: 3600 }, note: 'second' });
	const loading = store.load();
	assert.equal(store.status, 'loading');
	assert.equal(store.isLoading, true);
	const result = await loading;
	assert.equal(result.code, 0);
	assert.equal(store.status, 'ready');
	assert.equal(store.isLoading, false);
	assert.equal(store.message, '');
	assert.deepEqual(store.linkList.map((link) => link.note), ['second', 'first']);
	assert.deepEqual(store.describe.permissionList, PERMISSION_LIST);
	assert.deepEqual(store.validityList.map((one) => one.label), ['1 hour', '24 hours', '7 days', '30 days', 'No end']);
	assert.equal(store.countActive, 2);
	assert.equal(store.countKept, 2);
	assert.equal(store.issueReason, '');
	// asked again while shown: the links stay shown
	const again = store.load();
	assert.equal(store.status, 'ready');
	assert.equal(store.isLoading, true);
	await again;
});

test('the address of a link is the host\'s, else the one the service said', async (t) => {
	const { store } = storeCreate();
	t.after(() => store.dispose());
	const { data: link } = await store.create({ permissionList: ['read'], expire: 'none' });
	assert.equal(store.urlOf(link), 'https://example.org/open?link=token1');
	assert.equal(store.urlOf({ ...link, key: 'k7' }), 'https://example.org/open?link=k7');
	const { store: plain } = storeCreate({ storeOption: { urlBuild: null } });
	assert.equal(plain.urlOf({ ...link, url: 'https://service.example/l/token1' }), 'https://service.example/l/token1');
	assert.equal(plain.urlOf(link), '');
	const { store: failing } = storeCreate({ storeOption: { urlBuild: () => { throw new Error('no page'); } } });
	assert.equal(failing.urlOf({ ...link, url: 'https://service.example/l/token1' }), 'https://service.example/l/token1');
	assert.equal(store.urlOf(null), '');
});

test('a write answers { code, message, data } and its link is taken into the list', async (t) => {
	const { store, clock } = storeCreate();
	t.after(() => store.dispose());
	await store.load();
	const creating = store.create({ permissionList: ['read'], expire: { durationSec: 3600 }, note: 'a' });
	assert.equal(store.busy, 'create');
	assert.equal(store.isBusy, true);
	// one write at a time
	assert.equal((await store.create({ permissionList: ['read'], expire: 'none' })).code, -1);
	const created = await creating;
	assert.deepEqual(Object.keys(created).sort(), ['code', 'data', 'message']);
	assert.equal(created.code, 0);
	assert.equal(store.busy, '');
	assert.deepEqual(store.linkList.map((link) => link.linkId), ['id1']);
	clock.now += 1000;
	await store.create({ permissionList: ['read'], expire: 'none', note: 'b' });
	assert.deepEqual(store.linkList.map((link) => link.note), ['b', 'a']);

	const setting = store.set({ linkId: 'id1', note: 'a2' });
	assert.deepEqual([store.busy, store.busyLinkId], ['set', 'id1']);
	const changed = await setting;
	assert.equal(changed.data.note, 'a2');
	// what is not given is kept
	assert.deepEqual([changed.data.permissionList, changed.data.timeExpire], [['read'], '20261204_11000000+09']);
	assert.equal(store.linkGet('id1').note, 'a2');
	assert.deepEqual(store.linkList.map((link) => link.linkId), ['id2', 'id1']);

	const revoked = await store.revoke({ linkId: 'id1' });
	assert.equal(revoked.data.state, 'revoked');
	assert.equal(store.stateOf(store.linkGet('id1')), 'revoked');
	assert.equal(store.countActive, 1);
	assert.equal(store.countKept, 1);

	// by its id alone too
	const removed = await store.remove('id1');
	assert.deepEqual(removed, { code: 0, message: '', data: { linkId: 'id1' } });
	assert.deepEqual(store.linkList.map((link) => link.linkId), ['id2']);
});

test('a refusal is answered as it is, said in words, and changes nothing of the list', async (t) => {
	const { store } = storeCreate({ apiOption: { linkCountMax: 1 } });
	t.after(() => store.dispose());
	await store.load();
	await store.create({ permissionList: ['read'], expire: 'none' });
	assert.match(store.issueReason, /the limit of 1 link is reached/);
	const refused = await store.create({ permissionList: ['read'], expire: 'none' });
	assert.equal(refused.code, -10);
	assert.deepEqual(refused.data, { limit: 'linkCountMax' });
	assert.match(store.refusalTextOf(refused), /the limit of 1 link is reached/);
	assert.equal(store.linkList.length, 1);
	assert.equal((await store.set({ linkId: 'id1', permissionList: [] })).code, -1);
	assert.deepEqual(store.linkGet('id1').permissionList, ['read']);
	// the words of the host for a refusal it knows
	const { store: hosted } = storeCreate({ storeOption: { refusalTextGet: (result) => (result.data?.reason === 'groupRequired' ? 'an account admin gives the role that issues links' : '') } });
	assert.equal(hosted.refusalTextOf({ code: -8, message: 'forbidden', data: { reason: 'groupRequired' } }), 'an account admin gives the role that issues links');
	assert.equal(hosted.refusalTextOf({ code: -8, message: 'forbidden', data: { reason: 'accountDisabled' } }), 'forbidden');
});

test('a link gone at the service is not shown any more', async (t) => {
	const { api, store } = storeCreate();
	t.after(() => store.dispose());
	await store.create({ permissionList: ['read'], expire: 'none' });
	await api.remove({ linkId: 'id1' });
	const result = await store.set({ linkId: 'id1', note: 'x' });
	assert.equal(result.code, -3);
	assert.deepEqual(store.linkList, []);
});

test('a service out of reach is an answer too', async (t) => {
	const api = { list: async () => { throw new Error('offline'); }, create: async () => undefined };
	const store = new PublicLinkStore({ api, target });
	t.after(() => store.dispose());
	const result = await store.load();
	assert.equal(result.code, -9);
	assert.equal(store.status, 'error');
	assert.match(store.message, /could not be reached: offline/);
	assert.equal(store.statusCode, -9);
	assert.equal((await store.create({ permissionList: ['read'], expire: 'none' })).code, -9);
	assert.equal(store.busy, '');
	assert.equal((await new PublicLinkStore({ target }).load()).code, -1);
	// asked again once it answers: the links, and no message
	api.list = async () => ({ code: 0, message: '', data: { linkList: [], describe: { permissionList: PERMISSION_LIST, durationSec: { min: 60, max: 3600, offerList: [3600] }, linkCountMax: 5 } } });
	await store.load();
	assert.deepEqual([store.status, store.message], ['ready', '']);
});

test('a link expires in the page the moment its time passes, without a request', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const { api, store, clock } = storeCreate();
	t.after(() => store.dispose());
	let listCount = 0;
	const { list } = api;
	api.list = (arg) => { listCount += 1; return list(arg); };
	await store.create({ permissionList: ['read'], expire: { durationSec: 3600 }, note: 'an hour' });
	clock.now += 1000;
	await store.create({ permissionList: ['read'], expire: { durationSec: 7200 }, note: 'two hours' });
	const [second, first] = store.linkList;
	assert.equal(store.timeNext, T0 + 3600 * 1000);
	const stateList = [];
	// what an observer draws of the states, each time it differs
	const stop = autorun(() => {
		const drawn = `${store.stateOf(first)},${store.stateOf(second)},${store.countActive}`;
		if (stateList[stateList.length - 1] !== drawn) stateList.push(drawn);
	});
	// the clock of the page and the timer of the store go on together
	const advance = (ms) => { clock.now += ms; t.mock.timers.tick(ms); };
	advance(3598 * 1000);
	assert.equal(store.stateOf(first), 'active');
	advance(1000 + 100);
	assert.equal(store.stateOf(first), 'expired');
	assert.equal(store.stateOf(second), 'active');
	assert.equal(store.countActive, 1);
	// the history says the expiry, at the time the link ended
	assert.deepEqual(store.historyOf(first).map((one) => [one.state, one.why, one.time]), [['active', 'issued', '20261204_10000000+09'], ['expired', 'timePassed', '20261204_11000000+09']]);
	// the next look is at the end of the other link (the timer waits an hour at most, then looks again)
	assert.equal(store.timeNext, T0 + 1000 + 7200 * 1000);
	advance(3600 * 1000);
	assert.equal(store.stateOf(second), 'active');
	advance(1000);
	assert.equal(store.stateOf(second), 'expired');
	assert.equal(store.timeNext, 0);
	stop();
	assert.deepEqual(stateList, ['active,active,2', 'expired,active,1', 'expired,expired,0']);
	assert.equal(listCount, 0);
	// still counted by the limit: an expired link is kept
	assert.equal(store.countKept, 2);
});

test('a validity set on an expired link makes it active again, and it is watched again', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const { store, clock } = storeCreate();
	t.after(() => store.dispose());
	const { data: link } = await store.create({ permissionList: ['read'], expire: { durationSec: 60 } });
	clock.now += 61 * 1000;
	t.mock.timers.tick(61 * 1000);
	assert.equal(store.stateOf(store.linkGet(link.linkId)), 'expired');
	const restored = await store.set({ linkId: link.linkId, expire: { durationSec: 120 } });
	assert.equal(restored.data.state, 'active');
	assert.deepEqual(restored.data.stateHistory.map((one) => one.why), ['issued', 'timePassed', 'restored']);
	assert.equal(store.stateOf(store.linkGet(link.linkId)), 'active');
	clock.now += 121 * 1000;
	t.mock.timers.tick(121 * 1000);
	assert.equal(store.stateOf(store.linkGet(link.linkId)), 'expired');
});

test('a store let go looks at nothing; watched again, it does', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const { store, clock } = storeCreate();
	const { data: link } = await store.create({ permissionList: ['read'], expire: { durationSec: 60 } });
	store.dispose();
	assert.equal(store.timer, null);
	clock.now += 61 * 1000;
	t.mock.timers.tick(61 * 1000);
	// nobody read the clock again
	assert.equal(store.stateOf(store.linkGet(link.linkId)), 'active');
	store.watch();
	assert.equal(store.stateOf(store.linkGet(link.linkId)), 'expired');
	store.dispose();
});

test('another target: what was read is forgotten, and the links are asked again', async (t) => {
	const { api, store } = storeCreate();
	t.after(() => store.dispose());
	await store.create({ permissionList: ['read'], expire: 'none' });
	await api.create({ target: { documentId: 'd2' }, permissionList: ['write'], expire: 'none' });
	store.view.detailOpen('id1');
	store.targetSet({ documentId: 'd1' });
	assert.equal(store.linkList.length, 1);
	assert.notEqual(store.view.dialog, null);
	store.targetSet({ documentId: 'd2' });
	assert.deepEqual([store.linkList.length, store.status, store.view.dialog], [0, 'idle', null]);
	await store.load();
	assert.deepEqual(store.linkList.map((link) => link.permissionList), [['write']]);
});

test('an answer of a target left behind is dropped', async (t) => {
	const { api, store } = storeCreate({ apiOption: { delayMs: 5 } });
	t.after(() => store.dispose());
	await api.create({ target, permissionList: ['read'], expire: 'none' });
	const loading = store.load();
	store.targetSet({ documentId: 'd2' });
	await loading;
	assert.deepEqual([store.linkList.length, store.status], [0, 'idle']);
});

test('the view of a store: one dialog at a time, a draft forgotten with it, what was copied and what a change did said for a while', async (t) => {
	t.mock.timers.enable({ apis: ['setTimeout'] });
	const { store } = storeCreate();
	t.after(() => store.dispose());
	const { view } = store;
	view.issueOpen();
	assert.deepEqual(view.dialog, { kind: 'issue', linkId: '' });
	view.draftSet({ permissionList: ['read'], validityId: 'none', note: 'x' });
	view.draftMessageSet('refused');
	view.draftSet({ permissionList: ['read'], validityId: 'none', note: 'xy' });
	assert.equal(view.draftMessage, '');
	view.changeOpen('id1');
	assert.deepEqual([view.dialog, view.draft], [{ kind: 'change', linkId: 'id1' }, null]);
	view.confirmSet('revoke:id1');
	view.detailOpen('id1');
	assert.equal(view.confirm, '');
	view.dialogClose();
	assert.equal(view.dialog, null);
	view.copiedSet('row:id1');
	assert.equal(view.copiedKey, 'row:id1');
	t.mock.timers.tick(2000);
	assert.equal(view.copiedKey, '');
	// what a change did is said for a while
	view.noticeSet('Revoked: the link stopped working at once.');
	t.mock.timers.tick(7000);
	assert.equal(view.notice, 'Revoked: the link stopped working at once.');
	t.mock.timers.tick(2000);
	assert.equal(view.notice, '');
	// nothing to copy is said, as an error, and that stays until something else is done
	assert.equal(await view.copy('row:id1', ''), false);
	assert.deepEqual([view.notice, view.isNoticeError], ['there is nothing to copy', true]);
	t.mock.timers.tick(60000);
	assert.equal(view.notice, 'there is nothing to copy');
});
