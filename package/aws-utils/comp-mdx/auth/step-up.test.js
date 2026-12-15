import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DocAuthStore } from '../../../../main/frontend/src/store/DocAuthStore.ts';
import { authKindCognito } from './auth-kind-cognito.js';
import { AuthAccountModel } from './AuthAccountModel.js';
import { tokensRead } from './cognito-api.js';
import { fetchRun, tokenAnswerMake } from './auth-test-kit.js';
import { stepUpPlanGet, stepUpProofChoiceGet } from './step-up-plan.js';

// the step-up of the kind cognito (doc/auth-contract.md#what-an-app-asks, #the-authenticator-for-apps):
// what it offers for a refusal, and each way through it, opened by the auth layer of the page as any
// service refusal opens it. Cognito and the account service are a fetch of the test's own.

const CONFIG = { region: 'us-east-1', userPoolId: 'us-east-1_Pool', clientId: 'client-1', accountApiUrl: 'https://account.example.com' };
const REF = 'frontend:acc';
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const settle = async () => {
  for (let index = 0; index < 8; index++) await tick();
};

const refusalOf = (reason, patch = {}) => ({ code: reason === 'mfaSetupRequired' ? -8 : -7, message: 'asked', data: { reason, factorList: ['authenticator'], way: 'password', isAuthenticatorSet: false, isAuthenticatorAtSignIn: false, app: 'cv', ...patch } });

test('what is offered: only what the session can pass now', () => {
  const idsOf = (refusal) => stepUpPlanGet(refusal).choiceList.map((choice) => choice.id);
  const read = (result) => ({ ...result.data, code: result.code });
  // the authenticator for apps where it counts and is set; a code by email where it counts on top of a password
  assert.deepEqual(idsOf(read(refusalOf('mfaStepUpRequired', { factorList: ['authenticator', 'emailCode'], isAuthenticatorSet: true }))), ['authenticator', 'emailCode']);
  assert.deepEqual(idsOf(read(refusalOf('mfaStepUpRequired', { factorList: ['authenticator', 'emailCode'], isAuthenticatorSet: false }))), ['emailCode']);
  assert.deepEqual(idsOf(read(refusalOf('mfaStepUpRequired', { factorList: ['authenticator', 'emailCode'], isAuthenticatorSet: true, way: 'google' }))), ['authenticator']);
  // the account has nothing it could pass: set one up, or sign in with the password for a code by email
  assert.deepEqual(idsOf(read(refusalOf('mfaSetupRequired'))), ['setup']);
  assert.deepEqual(idsOf(read(refusalOf('mfaSetupRequired', { factorList: ['emailCode'], way: 'emailCode' }))), ['signIn']);
  assert.deepEqual(stepUpPlanGet(read(refusalOf('mfaSetupRequired', { factorList: ['emailCode'], way: 'google' }))).choiceList[0].wayList, ['password']);
  // only a sign-in passes the authenticator the pool asks at sign-in; a way not let in names the ways that are
  assert.deepEqual(stepUpPlanGet(read(refusalOf('mfaSignInRequired'))).choiceList, [{ id: 'signIn', label: 'Sign in again', note: 'With the password.', wayList: ['password'] }]);
  const way = stepUpPlanGet({ reason: 'wayNotAllowed', wayList: ['password', 'google'], app: 'cv' });
  assert.deepEqual(way.choiceList[0].wayList, ['password', 'google']);
  assert.match(way.says, /^The app cv lets you in only when you signed in with the password or Google/);
  // what the account service asks before setting one up
  assert.equal(stepUpProofChoiceGet({ code: -8, data: { reason: 'authenticatorProofRequired', factorList: ['emailCode'] } }, 'password'), 'emailCode');
  assert.equal(stepUpProofChoiceGet({ code: -8, data: { reason: 'authenticatorProofRequired', factorList: ['authenticator'] } }), 'authenticator');
  assert.equal(stepUpProofChoiceGet({ code: -8, data: { reason: 'authenticatorProofRequired', factorList: [] } }), '');
});

// the auth layer of a page with one Cognito provider, a person signed in with the password
function pageMake() {
  const kindList = [{ id: 'cognito', label: 'Amazon Cognito', description: '', typeId: 'aws-utils.auth-cognito', kind: authKindCognito }];
  const stores = {
    objectStore: {},
    objectFrontendStore: {
      declList: [{ id: 'acc' }],
      objectGet: (ref) => (ref === REF
        ? { status: 'found', id: 'acc', ref: REF, name: 'Account', description: '', typeId: 'aws-utils.auth-cognito', docPageAlias: 'page', metadata: { auth: CONFIG } }
        : { status: 'missing', message: '' }),
    },
  };
  const authStore = new DocAuthStore(stores, { kindList, url: 'https://page.example/' });
  const tokens = tokensRead(tokenAnswerMake({ refreshToken: 'refresh-0', jti: 'jti-0' }).AuthenticationResult);
  authStore.signInDone(REF, { data: tokens, identity: { subject: 'sub-ada', userName: 'ada@example.com' }, keep: 'memory' });
  return { authStore, tokens };
}

// what the account service and Cognito answer, as a test sets it: { check, start, confirm, remove } of
// the account service (a function of the call, or an answer), and the pool's step-up
function serviceAnswerOf(answerByRoute) {
  return (call) => {
    const route = call.url.replace('https://account.example.com', '');
    if (route.startsWith('/me/authenticator/')) {
      const answer = answerByRoute[route.replace('/me/authenticator/', '')];
      return { body: typeof answer === 'function' ? answer(call) : answer };
    }
    if (call.target === 'InitiateAuth') return { body: { ChallengeName: 'EMAIL_OTP', Session: 'sess-up', ChallengeParameters: { CODE_DELIVERY_DESTINATION: 'a***@e***.com' } } };
    if (call.target === 'RespondToAuthChallenge') return { body: tokenAnswerMake({ amr: ['pwd', 'email_otp', 'mfa'], refreshToken: 'refresh-up', jti: 'jti-up' }) };
    if (call.target === 'RevokeToken') return { body: {} };
    return { status: 400, body: { __type: 'Unexpected' } };
  };
}

test('the code of the authenticator for apps: checked for this session, and the request goes on', async () => {
  const { authStore, tokens } = pageMake();
  let isRight = false;
  await fetchRun(serviceAnswerOf({
    check: () => (isRight ? { code: 0, message: '', data: { user: {}, session: { way: 'password', factorList: ['authenticator'] } } } : { code: -1, message: 'the code does not match', data: { reason: 'codeMismatch' } }),
  }), async (callList) => {
    const passed = authStore.levelRefusalTake(REF, refusalOf('mfaStepUpRequired', { isAuthenticatorSet: true }));
    const model = authStore.stepUp.model;
    assert.equal(model.step, 'authenticatorCode');
    assert.equal(model.title, 'Enter a second code');
    model.fieldSet('code', '12');
    await model.submit();
    assert.match(model.message, /6 digits/);
    model.fieldSet('code', '123456');
    await model.submit();
    assert.match(model.message, /not right/);
    isRight = true;
    model.fieldSet('code', '654321');
    await model.submit();
    assert.equal(await passed, true);
    const checkList = callList.filter((call) => call.url.endsWith('/me/authenticator/check'));
    assert.deepEqual(checkList.map((call) => call.body), [{ code: '123456' }, { code: '654321' }]);
    assert.equal(checkList[0].headers.Authorization, `Bearer ${tokens.accessToken}`);
  });
});

test('a code by email: sent on a click, and its answer is a session of its own, the one before revoked', async () => {
  const { authStore, tokens } = pageMake();
  await fetchRun(serviceAnswerOf({}), async (callList) => {
    const passed = authStore.levelRefusalTake(REF, refusalOf('mfaStepUpRequired', { factorList: ['emailCode'] }));
    const model = authStore.stepUp.model;
    // nothing is sent before the person asks
    assert.equal(model.step, 'emailSend');
    assert.equal(callList.length, 0);
    await model.submit();
    assert.equal(model.step, 'emailCode');
    assert.equal(model.emailDestination, 'a***@e***.com');
    assert.deepEqual(callList[0].body.AuthParameters, { USERNAME: 'ada@example.com', ACCESS_TOKEN: tokens.accessToken, TARGET_ACR_VALUES: 'urn:cognito:loa:3' });
    model.fieldSet('code', '12345678');
    await model.submit();
    assert.equal(await passed, true);
    await settle();
    // the layer keeps the new session; the refresh token before is revoked
    const session = authStore.sessionGet(REF);
    assert.equal(session.data.refreshToken, 'refresh-up');
    assert.equal(session.identity.subject, 'sub-ada');
    const revoke = callList.find((call) => call.target === 'RevokeToken');
    assert.deepEqual(revoke.body, { Token: 'refresh-0', ClientId: 'client-1' });
    const credential = await authStore.credentialGet(REF, { consumer: { kind: 'test', id: 't', label: 'Test' } });
    assert.equal(credential.data.token, session.data.accessToken);
  });
});

test('several ways: the person picks one, and may go back to the others', async () => {
  const { authStore } = pageMake();
  await fetchRun(serviceAnswerOf({}), async () => {
    void authStore.levelRefusalTake(REF, refusalOf('mfaStepUpRequired', { factorList: ['authenticator', 'emailCode'], isAuthenticatorSet: true }));
    const model = authStore.stepUp.model;
    assert.equal(model.step, 'choose');
    assert.equal(model.isChoiceOffered, true);
    await model.choose('authenticator');
    assert.equal(model.step, 'authenticatorCode');
    model.back();
    assert.equal(model.step, 'choose');
    await model.choose('emailCode');
    assert.equal(model.step, 'emailCode');
    authStore.stepUpClose();
  });
});

test('setting up the authenticator for apps asks a code by email first, then shows its key, then takes its first code', async () => {
  const { authStore } = pageMake();
  let isProven = false;
  await fetchRun(serviceAnswerOf({
    start: () => (isProven
      ? { code: 0, message: '', data: { secret: 'JBSWY3DPEHPK3PXP', uri: 'otpauth://totp/Account:ada%40example.com?secret=JBSWY3DPEHPK3PXP&issuer=Account' } }
      : { code: -8, message: 'enter a code sent to the address first', data: { reason: 'authenticatorProofRequired', factorList: ['emailCode'] } }),
    confirm: { code: 0, message: '', data: { user: { isAuthenticatorSet: true } } },
  }), async (callList) => {
    const passed = authStore.levelRefusalTake(REF, refusalOf('mfaSetupRequired'));
    const model = authStore.stepUp.model;
    await settle();
    assert.equal(model.step, 'emailSend');
    assert.match(model.note, /first, a code sent to your address/);
    await model.submit();
    assert.equal(model.step, 'emailCode');
    isProven = true;
    model.fieldSet('code', '12345678');
    await model.submit();
    await settle();
    assert.equal(model.step, 'setupScan');
    assert.equal(model.secret, 'JBSWY3DPEHPK3PXP');
    model.fieldSet('code', '111111');
    await model.submit();
    assert.equal(await passed, true);
    const routeList = callList.filter((call) => call.url.includes('/me/authenticator/')).map((call) => call.url.replace('https://account.example.com/me/authenticator/', ''));
    assert.deepEqual(routeList, ['start', 'start', 'confirm']);
    // the second start is asked with the session the code by email made
    const startList = callList.filter((call) => call.url.endsWith('/start'));
    assert.notEqual(startList[0].headers.Authorization, startList[1].headers.Authorization);
  });
});

test('only a sign-in passes it: the sign-in dialog opens with the ways let in', async () => {
  const { authStore } = pageMake();
  const passed = authStore.levelRefusalTake(REF, { code: -7, message: '', data: { reason: 'wayNotAllowed', wayList: ['password'], way: 'emailCode', app: 'cv' } });
  const model = authStore.stepUp.model;
  assert.equal(model.step, 'signIn');
  const submitted = model.submit();
  await tick();
  // the sign-in dialog stands in its place, with the ways let in
  assert.equal(authStore.dialog.providerRef, REF);
  assert.deepEqual(authStore.dialog.model.wayAllowedList, ['password']);
  const tokens = tokensRead(tokenAnswerMake({ amr: ['pwd'], refreshToken: 'refresh-2' }).AuthenticationResult);
  authStore.signInDone(REF, { data: tokens, identity: { subject: 'sub-ada' }, keep: 'memory' });
  await submitted;
  assert.equal(await passed, true);
});

test('the account view removes its authenticator for apps once the session gave its code', async () => {
  const { authStore } = pageMake();
  let isProven = false;
  await fetchRun((call) => {
    if (call.url.endsWith('/me/authenticator/remove')) {
      return { body: isProven ? { code: 0, message: '', data: { user: { isAuthenticatorSet: false } } } : { code: -8, message: 'enter its code first', data: { reason: 'authenticatorProofRequired', factorList: ['authenticator'] } } };
    }
    if (call.url.endsWith('/me/authenticator/check')) {
      isProven = true;
      return { body: { code: 0, message: '', data: { user: {}, session: { way: 'password', factorList: ['authenticator'] } } } };
    }
    if (call.url.endsWith('/me')) return { body: { code: 0, message: '', data: { user: { userId: 'u-1', isAuthenticatorSet: !isProven, session: { way: 'password', factorList: [] } } } } };
    if (call.target === 'GetUser') return { body: { Username: 'ada@example.com', UserAttributes: [], UserMFASettingList: [] } };
    return { status: 400, body: { __type: 'Unexpected' } };
  }, async () => {
    const model = new AuthAccountModel({ authStore, providerRef: REF });
    await model.meLoad();
    model.authenticatorConfirmSet('remove');
    const removed = model.authenticatorRemove();
    await settle();
    // its code first, asked by the step-up, with why
    assert.equal(authStore.stepUp.reason, 'Removing the authenticator app asks its code first.');
    const stepUp = authStore.stepUp.model;
    assert.equal(stepUp.step, 'authenticatorCode');
    stepUp.fieldSet('code', '123456');
    await stepUp.submit();
    await removed;
    assert.equal(model.authenticator.isError, false);
    assert.match(model.authenticator.message, /removed/);
  });
});
