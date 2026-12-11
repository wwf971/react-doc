import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	PUBLIC_LINK_STATE_TONE, PUBLIC_LINK_STATE_WORD, PUBLIC_LINK_WHY_WORD, publicLinkCountActive, publicLinkCountKept, publicLinkDraftChangeOf, publicLinkDraftCreateOf,
	publicLinkDraftOf, publicLinkDraftPermissionToggle, publicLinkDraftProblemGet, publicLinkDurationLabelOf, publicLinkExpireOf, publicLinkHistoryOf,
	publicLinkIssueReasonGet, publicLinkListSort, publicLinkPermissionFixedMapOf, publicLinkPermissionListOf, publicLinkRefusalTextGet, publicLinkStateOf,
	publicLinkStateTimeOf, publicLinkTargetKeyOf, publicLinkTimeEndOf, publicLinkTimeMsOf, publicLinkTimeNextGet, publicLinkTimeTextOf, publicLinkValidityListOf,
} from './public-link.js';

const NOW = Date.UTC(2026, 11, 4, 3, 0, 0); // 2026-12-04 12:00 +09
const describe = {
	permissionList: [{ id: 'read', label: 'Read', says: 'it is shown' }, { id: 'write', label: 'Write', says: 'it is also changed' }],
	durationSec: { min: 60, max: 31622400, offerList: [3600, 86400, 604800, 2592000] },
	linkCountMax: 3,
};
const link = (linkId, patch = {}) => ({
	linkId, token: `token-${linkId}`, url: '', target: { documentId: 'd1' }, permissionList: ['read'], note: '', state: 'active',
	stateHistory: [{ state: 'active', time: '20261204_10000000+09', why: 'issued' }], timeExpire: null, timeCreated: '20261204_10000000+09', timeChanged: '20261204_10000000+09', ...patch,
});

test('a time text of the project is read with its zone, and written in one', () => {
	assert.equal(publicLinkTimeMsOf('20261204_12000000+09'), NOW);
	assert.equal(publicLinkTimeMsOf('20261203_22000050-05'), NOW + 500);
	assert.equal(publicLinkTimeMsOf('20261204_03000000'), NOW);
	assert.equal(publicLinkTimeMsOf(null), 0);
	assert.equal(publicLinkTimeMsOf('soon'), 0);
	assert.equal(publicLinkTimeTextOf(NOW, '+09'), '20261204_12000000+09');
	assert.equal(publicLinkTimeTextOf(NOW + 500, '-05'), '20261203_22000050-05');
	assert.equal(publicLinkTimeTextOf(NOW, '+00'), '20261204_03000000+00');
	// there and back, to the hundredth of a second
	assert.equal(publicLinkTimeMsOf(publicLinkTimeTextOf(NOW + 1234, '+09')), NOW + 1230);
});

test('the validities offered: those of the service inside its bounds, then no end', () => {
	assert.deepEqual(publicLinkValidityListOf(describe.durationSec).map((one) => one.label), ['1 hour', '24 hours', '7 days', '30 days', 'No end']);
	assert.deepEqual(publicLinkValidityListOf(describe.durationSec).map((one) => one.id), ['3600', '86400', '604800', '2592000', 'none']);
	// a service taking a week at most offers no thirty days; one saying nothing: the four of the package
	assert.deepEqual(publicLinkValidityListOf({ min: 60, max: 604800, offerList: [2592000, 604800, 3600, 3600] }).map((one) => one.id), ['3600', '604800', 'none']);
	assert.equal(publicLinkValidityListOf(undefined).length, 5);
	assert.deepEqual(publicLinkValidityListOf({ offerList: [] }).map((one) => one.durationSec), [3600, 86400, 604800, 2592000, 0]);
	assert.equal(publicLinkDurationLabelOf(60), '1 minute');
	assert.equal(publicLinkDurationLabelOf(90), '90 seconds');
	assert.equal(publicLinkDurationLabelOf(172800), '2 days');
	assert.equal(publicLinkDurationLabelOf(5400), '90 minutes');
	assert.equal(publicLinkDurationLabelOf(0), 'No end');
});

test('a validity as the service takes it, and when it would end', () => {
	assert.equal(publicLinkExpireOf('none'), 'none');
	assert.deepEqual(publicLinkExpireOf('3600'), { durationSec: 3600 });
	// nothing said: what the link has is kept
	assert.equal(publicLinkExpireOf('keep'), null);
	assert.equal(publicLinkExpireOf('never-heard-of'), null);
	assert.equal(publicLinkTimeEndOf('3600', NOW), NOW + 3600000);
	assert.equal(publicLinkTimeEndOf('none', NOW), 0);
	assert.equal(publicLinkTimeEndOf('keep', NOW), 0);
});

test('a link is expired the moment its time passes, whatever was answered', () => {
	assert.equal(publicLinkStateOf(link('a'), NOW), 'active');
	assert.equal(publicLinkStateOf(link('a', { timeExpire: '20261204_13000000+09' }), NOW), 'active');
	assert.equal(publicLinkStateOf(link('a', { timeExpire: '20261204_12000000+09' }), NOW), 'expired');
	assert.equal(publicLinkStateOf(link('a', { state: 'expired', timeExpire: '20261204_13000000+09' }), NOW), 'expired');
	assert.equal(publicLinkStateOf(link('a', { state: 'revoked', timeExpire: '20261204_11000000+09' }), NOW), 'revoked');
	assert.deepEqual(Object.keys(PUBLIC_LINK_STATE_WORD), ['active', 'expired', 'revoked']);
	assert.deepEqual(Object.keys(PUBLIC_LINK_STATE_TONE), ['active', 'expired', 'revoked']);
	assert.deepEqual(Object.keys(PUBLIC_LINK_WHY_WORD), ['issued', 'timePassed', 'restored', 'revoked']);
});

test('the history says the expiry of the clock when the service has not written it yet', () => {
	const ended = link('a', { timeExpire: '20261204_11000000+09' });
	assert.deepEqual(publicLinkHistoryOf(ended, NOW).map((one) => [one.state, one.why, one.time]), [
		['active', 'issued', '20261204_10000000+09'], ['expired', 'timePassed', '20261204_11000000+09'],
	]);
	assert.equal(publicLinkStateTimeOf(ended, NOW), '20261204_11000000+09');
	// before its time, and once it is written: the history as it is
	assert.equal(publicLinkHistoryOf(ended, NOW - 2 * 3600000).length, 1);
	const written = link('a', { state: 'expired', timeExpire: '20261204_11000000+09', stateHistory: [...ended.stateHistory, { state: 'expired', time: '20261204_11000000+09', why: 'timePassed' }] });
	assert.equal(publicLinkHistoryOf(written, NOW).length, 2);
	// the service answered it expired by its clock, its history still at active
	assert.equal(publicLinkHistoryOf({ ...ended, state: 'expired' }, NOW - 2 * 3600000).length, 2);
	assert.equal(publicLinkStateTimeOf(link('a'), NOW), '20261204_10000000+09');
});

test('the links of a list: the newest first, counted, and when to look again', () => {
	const list = [
		link('a', { timeCreated: '20261204_09000000+09' }),
		link('b', { timeCreated: '20261204_11000000+09', timeExpire: '20261204_11300000+09' }),
		link('c', { timeCreated: '20261204_11000000+09' }),
		link('e', { state: 'revoked', timeCreated: '20261204_08000000+09' }),
	];
	assert.deepEqual(publicLinkListSort(list).map((one) => one.linkId), ['c', 'b', 'a', 'e']);
	assert.equal(publicLinkCountActive(list, NOW), 2);
	assert.equal(publicLinkCountActive(list, NOW - 3600000), 3);
	assert.equal(publicLinkCountKept(list), 3);
	// the soonest end of a link still active
	assert.equal(publicLinkTimeNextGet([link('a', { timeExpire: '20261204_14000000+09' }), link('b', { timeExpire: '20261204_13000000+09' }), link('c', { timeExpire: '20261204_11000000+09' })], NOW), NOW + 3600000);
	assert.equal(publicLinkTimeNextGet([link('a'), link('b', { state: 'revoked', timeExpire: '20261204_13000000+09' })], NOW), 0);
});

test('what a link gives, in the order the service declares it', () => {
	assert.deepEqual(publicLinkPermissionListOf(link('a', { permissionList: ['write', 'read'] }), describe).map((one) => one.label), ['Read', 'Write']);
	// one the service declares no more: its id
	assert.deepEqual(publicLinkPermissionListOf(link('a', { permissionList: ['read', 'print'] }), describe).map((one) => one.label), ['Read', 'print']);
	assert.deepEqual(publicLinkPermissionListOf(link('a'), null).map((one) => one.label), ['read']);
});

test('a target is named the same whatever the order of its keys', () => {
	assert.equal(publicLinkTargetKeyOf({ a: 1, b: { d: 2, c: [1, 2] } }), publicLinkTargetKeyOf({ b: { c: [1, 2], d: 2 }, a: 1 }));
	assert.notEqual(publicLinkTargetKeyOf({ a: 1 }), publicLinkTargetKeyOf({ a: 2 }));
});

test('why a link cannot be issued, and what a refusal says', () => {
	const list = [link('a'), link('b'), link('c', { state: 'revoked' })];
	assert.equal(publicLinkIssueReasonGet({ linkList: list, describe }), '');
	// the limit counts what is not revoked
	assert.match(publicLinkIssueReasonGet({ linkList: [...list, link('d', { state: 'expired' })], describe }), /the limit of 3 links is reached: revoke one, or forget one that has expired/);
	assert.equal(publicLinkIssueReasonGet({ linkList: list, describe: null }), '');
	assert.equal(publicLinkRefusalTextGet({ code: 0 }, describe), '');
	assert.match(publicLinkRefusalTextGet({ code: -10, message: 'too many', data: { limit: 'linkCountMax' } }, describe), /the limit of 3 links is reached/);
	assert.equal(publicLinkRefusalTextGet({ code: -8, message: 'your account holds no role that issues links', data: { reason: 'groupRequired' } }, describe), 'your account holds no role that issues links');
	assert.equal(publicLinkRefusalTextGet({ code: -8, data: { reason: 'accountDisabled' } }, describe), 'the service refused this account');
	assert.equal(publicLinkRefusalTextGet({ code: -3 }, describe), 'this link is not there any more');
	assert.equal(publicLinkRefusalTextGet(null, describe), 'the service did not answer');
});

test('the draft of a new link: what the host fixes, the first thing declared, a validity offered', () => {
	assert.deepEqual(publicLinkDraftOf({ describe }), { permissionList: ['read'], validityId: 'none', note: '' });
	assert.deepEqual(publicLinkDraftOf({ describe, permissionFixedList: [{ id: 'write', why: 'always' }], durationSecDefault: 604800 }), { permissionList: ['write'], validityId: '604800', note: '' });
	// a validity the service does not offer: no end
	assert.equal(publicLinkDraftOf({ describe, durationSecDefault: 120 }).validityId, 'none');
	assert.deepEqual([...publicLinkPermissionFixedMapOf(['read', { id: 'write', why: 'a visitor writes' }])], [['read', 'every link gives it'], ['write', 'a visitor writes']]);
});

test('a permission of a draft is switched, one the host fixed stays, and a draft giving nothing is not saved', () => {
	const option = { describe, permissionFixedList: [{ id: 'read', why: 'a link always shows it' }] };
	let draft = publicLinkDraftOf(option);
	draft = publicLinkDraftPermissionToggle(draft, 'write', option);
	assert.deepEqual(draft.permissionList, ['read', 'write']);
	assert.deepEqual(publicLinkDraftPermissionToggle(draft, 'read', option).permissionList, ['read', 'write']);
	assert.deepEqual(publicLinkDraftPermissionToggle(draft, 'write', option).permissionList, ['read']);
	assert.equal(publicLinkDraftProblemGet(draft), '');
	assert.match(publicLinkDraftProblemGet({ ...draft, permissionList: [] }), /one thing at least/);
	assert.match(publicLinkDraftProblemGet({ ...draft, note: 'x'.repeat(201) }), /longer than 200/);
	assert.deepEqual(publicLinkDraftCreateOf({ permissionList: ['read'], validityId: '3600', note: ' for the team ' }), { permissionList: ['read'], expire: { durationSec: 3600 }, note: 'for the team' });
	assert.equal(publicLinkDraftCreateOf({ permissionList: ['read'], validityId: 'none', note: '' }).expire, 'none');
});

test('the draft of a link being changed asks only what differs', () => {
	const kept = link('a', { permissionList: ['read'], note: 'for the team', timeExpire: '20261205_10000000+09' });
	const draft = publicLinkDraftOf({ link: kept, describe });
	assert.deepEqual(draft, { permissionList: ['read'], validityId: 'keep', note: 'for the team' });
	assert.deepEqual(publicLinkDraftChangeOf(kept, draft), {});
	assert.deepEqual(publicLinkDraftChangeOf(kept, { ...draft, permissionList: ['read', 'write'] }), { permissionList: ['read', 'write'] });
	assert.deepEqual(publicLinkDraftChangeOf(kept, { ...draft, note: '' }), { note: '' });
	assert.deepEqual(publicLinkDraftChangeOf(kept, { ...draft, validityId: '86400' }), { expire: { durationSec: 86400 } });
	assert.deepEqual(publicLinkDraftChangeOf(kept, { ...draft, validityId: 'none' }), { expire: 'none' });
	// no end asked of a link without end: nothing
	assert.deepEqual(publicLinkDraftChangeOf(link('b'), { permissionList: ['read'], validityId: 'none', note: '' }), {});
	// a permission the host fixes since is added to the draft of a link that lacks it
	assert.deepEqual(publicLinkDraftOf({ link: link('c', { permissionList: ['write'] }), describe, permissionFixedList: ['read'] }).permissionList, ['read', 'write']);
});
