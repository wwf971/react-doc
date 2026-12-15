import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  AUTH_LEVEL_REASON_LIST, authLevelActionLabelGet, authLevelRefusalIs, authLevelRefusalKeyGet, authLevelRefusalRead, authLevelRefusalTextGet, authWayListText,
} from './doc-auth-level.js';

// a refusal of the level of a session as every service says it (doc_page_impl_auth.md#a-second-factor-asked-of-a-session):
// read whole, told from what is none, and said in words

const STEP_UP = {
  code: -7, message: 'the app cv asks a second factor of this session: enter a code',
  data: { reason: 'mfaStepUpRequired', factorList: ['authenticator', 'emailCode'], way: 'password', isAuthenticatorSet: true, isAuthenticatorAtSignIn: false, app: 'cv' },
};

test('a refusal of the level is read with every key', () => {
  assert.deepEqual(authLevelRefusalRead(STEP_UP), {
    reason: 'mfaStepUpRequired', code: -7, message: STEP_UP.message, factorList: ['authenticator', 'emailCode'], way: 'password', wayList: [],
    isAuthenticatorSet: true, isAuthenticatorAtSignIn: false, app: 'cv',
  });
  // a refusal that names no factor asks the authenticator (what counts where nothing is said)
  assert.deepEqual(authLevelRefusalRead({ code: -8, data: { reason: 'mfaSetupRequired' } }).factorList, ['authenticator']);
  // a way not let in says the ways that are, and asks no factor
  const way = authLevelRefusalRead({ code: -7, data: { reason: 'wayNotAllowed', wayList: ['password', 'google'], way: 'emailCode', app: 'cv' } });
  assert.deepEqual([way.wayList, way.way, way.factorList], [['password', 'google'], 'emailCode', []]);
  assert.equal(AUTH_LEVEL_REASON_LIST.length, 4);
});

test('what is no refusal of the level is none', () => {
  for (const result of [
    { code: 0, data: {} },
    { code: -7, data: null },
    { code: -8, data: { reason: 'roleRequired' } },
    // a link never steps up: its refusal is its own
    { code: -8, data: { reason: 'linkMfaRequired' } },
    { code: -1, data: { reason: 'mfaStepUpRequired' } },
    undefined,
  ]) {
    assert.equal(authLevelRefusalRead(result), undefined);
    assert.equal(authLevelRefusalIs(result), false);
  }
  assert.equal(authLevelRefusalIs(STEP_UP), true);
});

test('a refusal is told from another by what it asks', () => {
  const key = authLevelRefusalKeyGet(authLevelRefusalRead(STEP_UP));
  assert.equal(key, authLevelRefusalKeyGet(authLevelRefusalRead({ ...STEP_UP, data: { ...STEP_UP.data, factorList: ['emailCode', 'authenticator'] } })));
  assert.notEqual(key, authLevelRefusalKeyGet(authLevelRefusalRead({ ...STEP_UP, data: { ...STEP_UP.data, app: 'map-styles' } })));
  assert.notEqual(key, authLevelRefusalKeyGet(authLevelRefusalRead({ code: -8, data: { ...STEP_UP.data, reason: 'mfaSetupRequired' } })));
  assert.equal(authLevelRefusalKeyGet(undefined), '');
});

test('a refusal said in plain words, with the words of its button', () => {
  assert.equal(authLevelRefusalTextGet(STEP_UP), 'The app cv asks a second code of this session: enter one to go on.');
  assert.equal(authLevelRefusalTextGet({ code: -7, data: { reason: 'wayNotAllowed', wayList: ['password', 'google'] } }), 'This service lets you in only when you signed in with the password or Google: sign in again that way.');
  assert.match(authLevelRefusalTextGet({ code: -7, data: { reason: 'mfaSignInRequired', app: 'cv' } }), /^The app cv asks the code of your authenticator app at sign-in/);
  assert.match(authLevelRefusalTextGet({ code: -8, data: { reason: 'mfaSetupRequired' } }), /set up an authenticator app/);
  assert.equal(authLevelRefusalTextGet({ code: -8, data: { reason: 'roleRequired' } }), '');
  // what is read already is said the same
  assert.equal(authLevelRefusalTextGet(authLevelRefusalRead(STEP_UP)), authLevelRefusalTextGet(STEP_UP));
  assert.deepEqual(
    ['mfaStepUpRequired', 'mfaSetupRequired', 'mfaSignInRequired', 'wayNotAllowed'].map((reason) => authLevelActionLabelGet({ code: -7, data: { reason } })),
    ['Enter a code…', 'Set up…', 'Sign in again…', 'Sign in again…'],
  );
  assert.equal(authWayListText(['password', 'emailCode', 'google']), 'the password, a code sent to the address or Google');
  assert.equal(authWayListText([]), '');
});
