import assert from 'node:assert/strict';
import { test } from 'node:test';
import { factListBuild, identityText, serviceListRead, serviceStateBuild } from './center-format.js';

const RULE_LIST = [{ role: 'doc-page-user', isMfaRequired: false }, { role: 'doc-page-manage', isMfaRequired: true }];
const STATUS = { code: 0, message: '', data: { access: { use: RULE_LIST } } };
const URL_SERVICE = 'https://vault.example';

test('the services of a center are read from its entry, each once', () => {
	const list = serviceListRead({ serviceList: [
		{ key: 'vault', object: 'frontend:a', metadataKey: 'remoteVault', portal: 'manage', label: 'Vaults', factList: [{ key: 'size', label: 'Size', format: 'size' }, { label: 'no key' }] },
		{ key: 'vault', object: 'frontend:b' },
		{ key: 'none' },
		{ object: 'frontend:c' },
	] });
	assert.deepEqual(list.map((one) => [one.key, one.object, one.label]), [['vault', 'frontend:a', 'Vaults'], ['service-3', 'frontend:c', 'service-3']]);
	assert.deepEqual(list[0].factList, [{ key: 'size', label: 'Size', format: 'size' }]);
	assert.deepEqual(serviceListRead(undefined), []);
});

test('a service is said by what it answered', () => {
	assert.equal(serviceStateBuild({ url: '' }).state, 'notNamed');
	assert.equal(serviceStateBuild({ url: URL_SERVICE }).state, 'reading');
	assert.deepEqual(serviceStateBuild({ url: URL_SERVICE, status: { code: -9, message: 'not reached' } }), { state: 'notReached', says: 'not reached', action: 'readAgain' });
	assert.equal(serviceStateBuild({ url: URL_SERVICE, status: STATUS, roleList: ['doc-page-user'] }).state, 'reading');
	assert.equal(serviceStateBuild({ url: URL_SERVICE, status: STATUS, account: { code: 0, data: {} }, roleList: ['doc-page-user'] }).state, 'ok');
});

test('an account the service does not serve is told why, and what is left to it', () => {
	const role = serviceStateBuild({ url: URL_SERVICE, status: STATUS, roleList: ['doc-storage'] });
	assert.equal(role.state, 'roleRequired');
	assert.match(role.says, /the role doc-page-user, or the role doc-page-manage with a session that passed MFA/);
	assert.equal(serviceStateBuild({ url: URL_SERVICE, status: STATUS, account: { code: -8, data: { reason: 'roleRequired' } }, roleList: ['doc-page-user'] }).state, 'roleRequired');
	assert.deepEqual(
		[serviceStateBuild({ url: URL_SERVICE, status: STATUS, account: { code: -8, data: { reason: 'mfaSetupRequired' } } }), serviceStateBuild({ url: URL_SERVICE, status: STATUS, account: { code: -7, data: { reason: 'mfaSignInRequired' } } })].map((one) => [one.state, one.action]),
		[['mfaSetupRequired', 'stepUp'], ['mfaSignInRequired', 'stepUp']],
	);
	// a session the service asks more of than who it is: the step-up of the auth layer passes it, said in its words
	assert.deepEqual(
		['mfaStepUpRequired', 'wayNotAllowed'].map((reason) => serviceStateBuild({ url: URL_SERVICE, status: STATUS, account: { code: -7, data: { reason } } })).map((one) => [one.state, one.action, one.actionLabel]),
		[['mfaStepUpRequired', 'stepUp', 'Enter a code…'], ['wayNotAllowed', 'stepUp', 'Sign in again…']],
	);
	// a -7 that says no reason is the session itself: signing in again
	assert.equal(serviceStateBuild({ url: URL_SERVICE, status: STATUS, account: { code: -7, data: null } }).action, 'signIn');
	assert.equal(serviceStateBuild({ url: URL_SERVICE, status: STATUS, account: { code: -1, message: 'the service failed' } }).says, 'the service failed');
});

test('the facts of a block are the keys the center names', () => {
	assert.deepEqual(
		factListBuild([{ key: 'docPageCount', label: 'Doc pages', format: '' }, { key: 'size', label: 'Size', format: 'size' }, { key: 'none', label: 'None', format: '' }], { docPageCount: 3, size: 1536 }),
		[{ label: 'Doc pages', text: '3' }, { label: 'Size', text: '1.5 KB' }, { label: 'None', text: '—' }],
	);
});

test('who is signed in is said by a name, an address or a user name', () => {
	assert.equal(identityText({ name: 'Ada', email: 'ada@example.com' }), 'Ada');
	assert.equal(identityText({ name: '', email: 'ada@example.com', userName: 'ada' }), 'ada@example.com');
	assert.equal(identityText(undefined), '');
});
