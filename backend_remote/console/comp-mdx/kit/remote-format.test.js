import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	KEY_EXPIRE_DAY_DEFAULT, KEY_EXPIRE_DAY_LIST, accessRoleHeld, accessRuleListText, countText, durationText, keyDoorNoteGet, keyEndText, keyGrantText, keyNameNext, keyReasonGet,
	placeBuild, placeRead, sizeText, timeMsOf,
} from './remote-format.js';

test('a size is said in the unit it fills', () => {
	assert.equal(sizeText(0), '0 B');
	assert.equal(sizeText(695), '695 B');
	assert.equal(sizeText(1536), '1.5 KB');
	assert.equal(sizeText(46 * 1024), '46 KB');
	assert.equal(sizeText(4534519), '4.3 MB');
	assert.equal(sizeText(21403114), '20 MB');
});

test('a count names one thing or several', () => {
	assert.equal(countText(1, 'parse', 'parses'), '1 parse');
	assert.equal(countText(0, 'parse', 'parses'), '0 parses');
});

test('a duration is short', () => {
	assert.equal(durationText(480), '480 ms');
	assert.equal(durationText(1234), '1.2 s');
	assert.equal(durationText(42000), '42 s');
	assert.equal(durationText(65000), '1 min 5 s');
});

test('a place is read from its path and written back', () => {
	assert.deepEqual(placeRead('/'), { section: '', id: '', rest: [] });
	assert.deepEqual(placeRead('/commit/w6v1/package/oa'), { section: 'commit', id: 'w6v1', rest: ['package', 'oa'] });
	assert.equal(placeBuild('commit', 'w6v1', ['package', 'oa']), '/commit/w6v1/package/oa');
	assert.equal(placeBuild('repo'), '/repo');
	assert.equal(placeBuild('parse', 'p1', ['comp-mdx']), '/parse/p1/comp-mdx');
});

test('the access rules of a service are said in words', () => {
	const ruleList = [{ role: 'doc-page-user', isMfaRequired: false }, { role: 'doc-page-manage', isMfaRequired: true }];
	assert.equal(accessRuleListText(ruleList), 'the role doc-page-user, or the role doc-page-manage with a session that passed MFA');
	assert.equal(accessRuleListText([{ role: '' }]), 'any account');
	assert.equal(accessRuleListText(undefined), '');
	assert.equal(accessRoleHeld(ruleList, ['doc-storage']), false);
	assert.equal(accessRoleHeld(ruleList, ['doc-page-manage']), true);
	assert.equal(accessRoleHeld([{ role: '' }], []), true);
	assert.equal(accessRoleHeld([], ['doc-page-user']), false);
});

test('a time of the project is read in its zone', () => {
	assert.equal(timeMsOf('20261130_08354684+00'), Date.UTC(2026, 10, 30, 8, 35, 46, 840));
	assert.equal(timeMsOf('20261130_17354684+09'), Date.UTC(2026, 10, 30, 8, 35, 46, 840));
	assert.ok(Number.isNaN(timeMsOf('')));
});

test('a key says when it ends, its next free name, and its grants as the service names them', () => {
	const now = Date.UTC(2026, 10, 30, 8, 0, 0);
	assert.equal(keyEndText({ timeExpire: '20270228_08354684+00', isExpired: false }, now), 'in 90 days');
	assert.equal(keyEndText({ timeExpire: '20261201_07000000+00' }, now), 'within a day');
	assert.equal(keyEndText({ timeExpire: '20261202_09000000+00' }, now), 'in 2 days');
	assert.equal(keyEndText({ timeExpire: '20261101_00000000+00' }, now), 'ended');
	assert.equal(keyEndText({ timeExpire: '20271101_00000000+00', isExpired: true }, now), 'ended');
	assert.equal(keyNameNext('Push key of Guide', []), 'Push key of Guide');
	assert.equal(keyNameNext('Push key of Guide', ['Push key of Guide', 'Push key of Guide 2']), 'Push key of Guide 3');
	const permissionList = [{ permission: 'version.push', label: 'Push versions of a doc page', scopeList: [] }];
	assert.equal(keyGrantText({ permission: 'version.push', vaultId: 'v1' }, permissionList), 'Push versions of a doc page (vaultId v1)');
	assert.equal(keyGrantText({ permission: 'other' }, permissionList), 'other');
	assert.deepEqual(KEY_EXPIRE_DAY_LIST.includes(KEY_EXPIRE_DAY_DEFAULT), true);
	assert.equal(keyReasonGet({ isKeyDoorOn: true, permissionList }), '');
	assert.equal(keyReasonGet({ isKeyDoorOn: false, permissionList }), '');
	assert.match(keyDoorNoteGet({ isKeyDoorOn: false, permissionList }), /closed/);
	assert.equal(keyDoorNoteGet({ isKeyDoorOn: true, permissionList }), '');
	assert.equal(keyReasonGet({ isKeyDoorOn: true, permissionList: [] }), 'This service gives no key');
});
