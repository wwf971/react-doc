import assert from 'node:assert/strict';
import { test } from 'node:test';
import { publicLinkApiMemoryCreate } from './public-link-api-memory.js';

const T0 = Date.UTC(2026, 11, 4, 1, 0, 0); // 2026-12-04 10:00 +09
const PERMISSION_LIST = [{ id: 'read', label: 'Read', says: 'it is shown' }, { id: 'write', label: 'Write', says: 'it is also changed' }];
const target = { documentId: 'd1' };

// an api on a clock the test moves, with ids and tokens that can be told apart
function apiCreate(option = {}) {
	const clock = { now: T0 };
	let count = 0;
	const api = publicLinkApiMemoryCreate({
		permissionList: PERMISSION_LIST, timeNowGet: () => clock.now, timeZone: '+09', idMake: () => `id${count += 1}`, tokenMake: () => `token${count}`, ...option,
	});
	return { api, clock };
}

test('a link issued: its shape, its state, its history, the times with their zone', async () => {
	const { api } = apiCreate();
	const result = await api.create({ target, permissionList: ['write', 'read'], expire: { durationSec: 3600 }, note: 'for the team' });
	assert.equal(result.code, 0);
	assert.deepEqual(result.data, {
		linkId: 'id1', token: 'token1', url: '', target: { documentId: 'd1' },
		// in the order the api declares them
		permissionList: ['read', 'write'], note: 'for the team', state: 'active',
		stateHistory: [{ state: 'active', time: '20261204_10000000+09', why: 'issued' }],
		timeExpire: '20261204_11000000+09', timeCreated: '20261204_10000000+09', timeChanged: '20261204_10000000+09',
	});
	// every answer is { code, message, data } and nothing else
	assert.deepEqual(Object.keys(result).sort(), ['code', 'data', 'message']);
	const endless = await api.create({ target, permissionList: ['read'], expire: 'none' });
	assert.equal(endless.data.timeExpire, null);
	assert.equal(endless.data.note, '');
	assert.equal((await api.create({ target, permissionList: ['read'], expire: { durationSec: 0 } })).data.timeExpire, null);
});

test('the links of a target, the newest first, with what a link may be', async () => {
	const { api, clock } = apiCreate({ linkCountMax: 7, durationSec: { min: 30, max: 86400, offerList: [60, 3600] } });
	await api.create({ target, permissionList: ['read'], expire: 'none' });
	clock.now += 1000;
	await api.create({ target: { documentId: 'd2' }, permissionList: ['read'], expire: 'none' });
	clock.now += 1000;
	await api.create({ target, permissionList: ['read'], expire: 'none' });
	const result = await api.list({ documentId: 'd1' });
	assert.equal(result.code, 0);
	assert.deepEqual(result.data.linkList.map((link) => link.linkId), ['id3', 'id1']);
	assert.deepEqual(result.data.describe, { permissionList: PERMISSION_LIST, durationSec: { min: 30, max: 86400, offerList: [60, 3600] }, linkCountMax: 7 });
	assert.deepEqual((await api.list({ documentId: 'none' })).data.linkList, []);
	assert.equal((await api.list('d1')).code, -1);
});

test('the address of a link is built when the api is given how', async () => {
	const { api } = apiCreate({ urlBuild: (token) => `https://example.org/open?link=${token}` });
	assert.equal((await api.create({ target, permissionList: ['read'], expire: 'none' })).data.url, 'https://example.org/open?link=token1');
});

test('a state is a fact of time: expired once its time passes, written into the history when the link is next written', async () => {
	const { api, clock } = apiCreate();
	const { data: link } = await api.create({ target, permissionList: ['read'], expire: { durationSec: 3600 } });
	clock.now = T0 + 3600 * 1000 - 1;
	assert.equal((await api.list(target)).data.linkList[0].state, 'active');
	clock.now = T0 + 3600 * 1000;
	const expired = (await api.list(target)).data.linkList[0];
	assert.equal(expired.state, 'expired');
	// the expiry is not written yet
	assert.equal(expired.stateHistory.length, 1);
	assert.equal(expired.timeChanged, '20261204_10000000+09');
	// a note set later writes it, at the time the link ended; the link stays expired
	clock.now = T0 + 5 * 3600 * 1000;
	const noted = (await api.set({ linkId: link.linkId, note: 'ended' })).data;
	assert.equal(noted.state, 'expired');
	assert.deepEqual(noted.stateHistory.map((one) => [one.state, one.why, one.time]), [['active', 'issued', '20261204_10000000+09'], ['expired', 'timePassed', '20261204_11000000+09']]);
	assert.equal(noted.timeChanged, '20261204_15000000+09');
});

test('a validity set on a link that ended makes it active again; no end makes it permanent', async () => {
	const { api, clock } = apiCreate();
	const { data: link } = await api.create({ target, permissionList: ['read'], expire: { durationSec: 3600 } });
	clock.now = T0 + 2 * 3600 * 1000;
	const restored = (await api.set({ linkId: link.linkId, expire: { durationSec: 86400 } })).data;
	assert.equal(restored.state, 'active');
	assert.equal(restored.timeExpire, '20261205_12000000+09');
	assert.deepEqual(restored.stateHistory.map((one) => [one.state, one.why]), [['active', 'issued'], ['expired', 'timePassed'], ['active', 'restored']]);
	assert.equal(restored.stateHistory[2].time, '20261204_12000000+09');
	const endless = (await api.set({ linkId: link.linkId, expire: 'none' })).data;
	assert.equal(endless.timeExpire, null);
	assert.equal(endless.state, 'active');
	// a validity of a link still active changes its end, not its history
	assert.equal(endless.stateHistory.length, 3);
});

test('what is not given is kept, and a change that changes nothing writes nothing', async () => {
	const { api, clock } = apiCreate();
	const changeList = [];
	const { api: apiTold } = apiCreate({ onChange: (rowList) => changeList.push(rowList.length) });
	const { data: link } = await api.create({ target, permissionList: ['read'], expire: { durationSec: 3600 }, note: 'first' });
	clock.now += 60000;
	const changed = (await api.set({ linkId: link.linkId, permissionList: ['read', 'write'] })).data;
	assert.deepEqual([changed.permissionList, changed.note, changed.timeExpire], [['read', 'write'], 'first', '20261204_11000000+09']);
	assert.equal(changed.timeChanged, '20261204_10010000+09');
	clock.now += 60000;
	const same = (await api.set({ linkId: link.linkId, permissionList: ['write', 'read'], note: 'first' })).data;
	assert.equal(same.timeChanged, '20261204_10010000+09');
	// whoever keeps the rows is told of every write, and of nothing else
	const { data: told } = await apiTold.create({ target, permissionList: ['read'], expire: 'none' });
	await apiTold.set({ linkId: told.linkId, note: '' });
	await apiTold.set({ linkId: told.linkId, note: 'now' });
	await apiTold.list(target);
	assert.deepEqual(changeList, [1, 1]);
});

test('a revoked link is final: at once, not changed, a second revoke answers it as it is', async () => {
	const { api, clock } = apiCreate();
	const { data: link } = await api.create({ target, permissionList: ['read'], expire: { durationSec: 3600 } });
	clock.now += 1000;
	const revoked = (await api.revoke({ linkId: link.linkId })).data;
	assert.equal(revoked.state, 'revoked');
	assert.deepEqual(revoked.stateHistory.map((one) => [one.state, one.why]), [['active', 'issued'], ['revoked', 'revoked']]);
	clock.now += 1000;
	const again = (await api.revoke({ linkId: link.linkId })).data;
	assert.equal(again.stateHistory.length, 2);
	assert.equal(again.timeChanged, revoked.timeChanged);
	// its time passing later changes nothing of it
	clock.now = T0 + 2 * 3600 * 1000;
	assert.equal((await api.list(target)).data.linkList[0].state, 'revoked');
	const refused = await api.set({ linkId: link.linkId, expire: 'none' });
	assert.equal(refused.code, -1);
	assert.match(refused.message, /revoked link is not changed/);
	// a link that ended is revoked with its expiry written first
	const { data: other } = await api.create({ target, permissionList: ['read'], expire: { durationSec: 60 } });
	clock.now += 120000;
	assert.deepEqual((await api.revoke({ linkId: other.linkId })).data.stateHistory.map((one) => one.why), ['issued', 'timePassed', 'revoked']);
});

test('a link is forgotten in any state', async () => {
	const { api } = apiCreate();
	const { data: link } = await api.create({ target, permissionList: ['read'], expire: 'none' });
	assert.deepEqual(await api.remove({ linkId: link.linkId }), { code: 0, message: '', data: { linkId: link.linkId } });
	assert.deepEqual((await api.list(target)).data.linkList, []);
	assert.equal((await api.remove({ linkId: link.linkId })).code, -3);
	assert.equal((await api.set({ linkId: link.linkId, note: 'x' })).code, -3);
	assert.equal((await api.revoke({ linkId: 'never' })).code, -3);
	assert.equal((await api.revoke({})).code, -3);
});

test('the limit counts the links that are not revoked', async () => {
	const { api } = apiCreate({ linkCountMax: 2 });
	const { data: first } = await api.create({ target, permissionList: ['read'], expire: 'none' });
	await api.create({ target: { documentId: 'd2' }, permissionList: ['read'], expire: 'none' });
	const refused = await api.create({ target, permissionList: ['read'], expire: 'none' });
	assert.equal(refused.code, -10);
	assert.deepEqual(refused.data, { limit: 'linkCountMax' });
	await api.revoke({ linkId: first.linkId });
	assert.equal((await api.create({ target, permissionList: ['read'], expire: 'none' })).code, 0);
});

test('arguments out of their grammar are refused, and nothing is made', async () => {
	const { api } = apiCreate();
	for (const request of [
		{ target, permissionList: [], expire: 'none' },
		{ target, permissionList: ['print'], expire: 'none' },
		{ target, permissionList: 'read', expire: 'none' },
		{ target, permissionList: ['read'] },
		{ target, permissionList: ['read'], expire: { durationSec: 59 } },
		{ target, permissionList: ['read'], expire: { durationSec: 366 * 86400 + 1 } },
		{ target, permissionList: ['read'], expire: { durationSec: 3600.5 } },
		{ target, permissionList: ['read'], expire: 'forever' },
		{ target, permissionList: ['read'], expire: 'none', note: 'x'.repeat(201) },
		{ target, permissionList: ['read'], expire: 'none', note: 7 },
		{ target: 'd1', permissionList: ['read'], expire: 'none' },
		{ permissionList: ['read'], expire: 'none' },
	]) {
		const result = await api.create(request);
		assert.equal(result.code, -1, JSON.stringify(request));
		assert.equal(typeof result.message, 'string');
	}
	assert.equal(api.rowListGet().length, 0);
	const { data: link } = await api.create({ target, permissionList: ['read'], expire: 'none' });
	assert.equal((await api.set({ linkId: link.linkId, permissionList: [] })).code, -1);
	assert.equal((await api.set({ linkId: link.linkId, expire: { durationSec: 1 } })).code, -1);
	assert.equal((await api.set({ linkId: link.linkId, note: 'x'.repeat(201) })).code, -1);
});

test('the rows an app keeps are taken back: the same links, their states by the clock', async () => {
	const { api, clock } = apiCreate();
	const { data: link } = await api.create({ target, permissionList: ['read'], expire: { durationSec: 3600 }, note: 'kept' });
	const rowList = api.rowListGet();
	assert.deepEqual(Object.keys(rowList[0]).sort(), ['linkId', 'note', 'permissionList', 'stateHistory', 'target', 'timeChangedMs', 'timeCreatedMs', 'timeExpireMs', 'token']);
	// a copy: changing it changes nothing of the api
	rowList[0].note = 'changed outside';
	assert.equal((await api.list(target)).data.linkList[0].note, 'kept');
	const later = publicLinkApiMemoryCreate({ permissionList: PERMISSION_LIST, timeNowGet: () => clock.now + 2 * 3600 * 1000, timeZone: '+09', rowList: api.rowListGet() });
	const [kept] = (await later.list(target)).data.linkList;
	assert.equal(kept.linkId, link.linkId);
	assert.equal(kept.token, link.token);
	assert.equal(kept.state, 'expired');
});

test('ids and tokens of its own are random texts of 0-9 a-z', async () => {
	const api = publicLinkApiMemoryCreate({ permissionList: PERMISSION_LIST });
	const { data: link } = await api.create({ target, permissionList: ['read'], expire: 'none' });
	assert.match(link.token, /^[0-9a-z]{24}$/);
	assert.match(link.linkId, /^[0-9a-z]{12}$/);
	assert.match(link.timeCreated, /^\d{8}_\d{8}[+-]\d{2}$/);
});
