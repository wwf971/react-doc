import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authKindCognito } from './auth-kind-cognito.js';
import { accountAuthOfStatusRead } from './account-api.js';
import {
  cognitoChallengeAnswer, cognitoSignInByEmailCode, cognitoSignUp, cognitoSignUpConfirm, cognitoSignUpResend, cognitoStepUpByEmailCode,
} from './cognito-api.js';
import { AuthSignInModel } from './AuthSignInModel.js';
import { fetchRun, tokenAnswerMake } from './auth-test-kit.js';

// signing in by a code sent to the address, the step-up of a session to such a code, and registering
// without a password through the sign-up client (doc/auth-contract.md#signing-in-inside-the-page,
// #registering-inside-the-page, #what-an-app-asks): what is asked of Cognito, and how the sign-in form
// goes through it. Cognito and the account service are a fetch of the test's own.

const CONFIG = { region: 'us-east-1', userPoolId: 'us-east-1_Pool', clientId: 'client-1', accountApiUrl: 'https://account.example.com' };
const PROVIDER = { ref: 'frontend:acc', kindId: 'cognito', status: 'ready', config: CONFIG };
const COGNITO_URL = 'https://cognito-idp.us-east-1.amazonaws.com/';
const STATUS = {
  service: 'react-doc-account', contractVersion: 1,
  auth: { kind: 'cognito', region: 'us-east-1', userPoolId: 'us-east-1_Pool', clientId: 'client-1', wayList: ['password', 'emailCode'], signUpClientId: 'client-signup' },
  signUp: { mode: 'open', wayList: ['password', 'emailCode'], isRequestOffered: false, policyByName: { cv: { mode: 'open', wayList: ['emailCode'] } } },
  isRegisterRequestOffered: false,
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

const cognitoRefusal = (type, message) => ({ status: 400, body: { __type: type, message } });

test('signing in by a code sent to the address: USER_AUTH with EMAIL_OTP preferred, then the code', async () => {
  await fetchRun((call) => {
    if (call.target === 'InitiateAuth') return { body: { ChallengeName: 'EMAIL_OTP', Session: 'sess-1', ChallengeParameters: { CODE_DELIVERY_DELIVERY_MEDIUM: 'EMAIL', CODE_DELIVERY_DESTINATION: 'a***@e***.com', USERNAME: 'ada@example.com' } } };
    return { body: tokenAnswerMake({ amr: ['email_otp'] }) };
  }, async (callList) => {
    const begun = await cognitoSignInByEmailCode(CONFIG, 'ada@example.com');
    assert.deepEqual(callList[0].body, { AuthFlow: 'USER_AUTH', ClientId: 'client-1', AuthParameters: { USERNAME: 'ada@example.com', PREFERRED_CHALLENGE: 'EMAIL_OTP' } });
    assert.equal(callList[0].url, COGNITO_URL);
    const challenge = begun.data.challenge;
    assert.deepEqual([challenge.name, challenge.session, challenge.userName, challenge.parameters.CODE_DELIVERY_DESTINATION], ['EMAIL_OTP', 'sess-1', 'ada@example.com', 'a***@e***.com']);
    const answered = await cognitoChallengeAnswer(CONFIG, challenge, { EMAIL_OTP_CODE: '12345678' });
    assert.deepEqual(callList[1].body, { ChallengeName: 'EMAIL_OTP', ClientId: 'client-1', Session: 'sess-1', ChallengeResponses: { USERNAME: 'ada@example.com', EMAIL_OTP_CODE: '12345678' } });
    assert.equal(answered.data.tokens.refreshToken, 'refresh-1');
  });
});

test('a choice the pool offers is read with what it offers, and answered with the code chosen', async () => {
  await fetchRun((call) => {
    if (call.target === 'InitiateAuth') return { body: { ChallengeName: 'SELECT_CHALLENGE', Session: 'sess-2', ChallengeParameters: {}, AvailableChallenges: ['PASSWORD_SRP', 'PASSWORD', 'EMAIL_OTP'] } };
    return { body: { ChallengeName: 'EMAIL_OTP', Session: 'sess-3', ChallengeParameters: { CODE_DELIVERY_DESTINATION: 'a***' } } };
  }, async (callList) => {
    const begun = await cognitoSignInByEmailCode(CONFIG, 'ada@example.com');
    assert.deepEqual(begun.data.challenge.availableList, ['PASSWORD_SRP', 'PASSWORD', 'EMAIL_OTP']);
    const next = await cognitoChallengeAnswer(CONFIG, begun.data.challenge, { ANSWER: 'EMAIL_OTP' });
    assert.deepEqual(callList[1].body.ChallengeResponses, { USERNAME: 'ada@example.com', ANSWER: 'EMAIL_OTP' });
    assert.equal(callList[1].body.ChallengeName, 'SELECT_CHALLENGE');
    assert.equal(next.data.challenge.name, 'EMAIL_OTP');
  });
});

test('a session stepped up to a code by email: its access token and the level asked, then new tokens', async () => {
  const tokens = { accessToken: 'access-0', idToken: 'id-0', refreshToken: 'refresh-0', timeExpire: Date.now() + 3600000 };
  await fetchRun((call) => {
    if (call.target === 'InitiateAuth') return { body: { ChallengeName: 'EMAIL_OTP', Session: 'sess-4', ChallengeParameters: { CODE_DELIVERY_DESTINATION: 'a***' } } };
    return { body: tokenAnswerMake({ amr: ['pwd', 'email_otp', 'mfa'], refreshToken: 'refresh-new', jti: 'jti-new' }) };
  }, async (callList) => {
    const begun = await cognitoStepUpByEmailCode(CONFIG, tokens, 'ada@example.com');
    assert.deepEqual(callList[0].body, {
      AuthFlow: 'USER_AUTH', ClientId: 'client-1',
      AuthParameters: { USERNAME: 'ada@example.com', ACCESS_TOKEN: 'access-0', TARGET_ACR_VALUES: 'urn:cognito:loa:3' },
    });
    const answered = await cognitoChallengeAnswer(CONFIG, begun.data.challenge, { EMAIL_OTP_CODE: '87654321' });
    assert.equal(answered.data.tokens.refreshToken, 'refresh-new');
  });
  // a session the pool cannot step up says so in words
  await fetchRun(() => cognitoRefusal('InvalidParameterException', 'Requested authentication level cannot be satisfied'), async () => {
    const refused = await cognitoStepUpByEmailCode(CONFIG, tokens, 'ada@example.com');
    assert.equal(refused.code, -1);
    assert.equal(refused.data.errorType, 'InvalidParameterException');
    assert.match(refused.message, /did not begin with the password/);
  });
});

test('registering goes through the sign-up client, with a password or without one', async () => {
  await fetchRun((call) => ({ body: call.target === 'SignUp' ? { UserConfirmed: false, CodeDeliveryDetails: { Destination: 'a***' } } : {} }), async (callList) => {
    await cognitoSignUp(CONFIG, { email: 'ada@example.com', name: 'Ada', returnUrl: 'https://page.example/', policy: 'cv', clientIdSignUp: 'client-signup' });
    assert.deepEqual(callList[0].body, {
      ClientId: 'client-signup', Username: 'ada@example.com',
      UserAttributes: [{ Name: 'email', Value: 'ada@example.com' }, { Name: 'name', Value: 'Ada' }],
      ClientMetadata: { returnUrl: 'https://page.example/', policy: 'cv', way: 'emailCode' },
    });
    await cognitoSignUp(CONFIG, { email: 'ada@example.com', password: 'secret-1' });
    // a pool without a sign-up client is registered through the client of the provider
    assert.deepEqual(callList[1].body, { ClientId: 'client-1', Username: 'ada@example.com', Password: 'secret-1', UserAttributes: [{ Name: 'email', Value: 'ada@example.com' }] });
    await cognitoSignUpConfirm(CONFIG, 'ada@example.com', '123456', 'client-signup');
    await cognitoSignUpResend(CONFIG, 'ada@example.com', '', 'client-signup');
    assert.deepEqual(callList.slice(2).map((call) => [call.target, call.body.ClientId]), [['ConfirmSignUp', 'client-signup'], ['ResendConfirmationCode', 'client-signup']]);
  });
  assert.deepEqual(accountAuthOfStatusRead(CONFIG, { code: 0, data: STATUS }), { wayList: ['password', 'emailCode'], clientIdSignUp: 'client-signup' });
  assert.deepEqual(accountAuthOfStatusRead(CONFIG, { code: -9 }), { wayList: ['password'], clientIdSignUp: 'client-1' });
});

// ---------- the sign-in form ----------

function authStoreMake() {
  const doneList = [];
  return { doneList, signInDone: (ref, session) => doneList.push({ ref, session }) };
}

function cognitoAnswerOf({ selectList } = {}) {
  return (call) => {
    if (call.url === 'https://account.example.com/status') return { body: { code: 0, message: '', data: STATUS } };
    if (call.target === 'InitiateAuth' && call.body.AuthFlow === 'USER_AUTH') {
      if (selectList) return { body: { ChallengeName: 'SELECT_CHALLENGE', Session: 'sess-s', ChallengeParameters: {}, AvailableChallenges: selectList } };
      return { body: { ChallengeName: 'EMAIL_OTP', Session: 'sess-e', ChallengeParameters: { CODE_DELIVERY_DESTINATION: 'a***@e***.com' } } };
    }
    if (call.target === 'RespondToAuthChallenge' && call.body.ChallengeName === 'SELECT_CHALLENGE') {
      return { body: { ChallengeName: 'EMAIL_OTP', Session: 'sess-e2', ChallengeParameters: { CODE_DELIVERY_DESTINATION: 'a***@e***.com' } } };
    }
    if (call.target === 'RespondToAuthChallenge' && call.body.ChallengeResponses.EMAIL_OTP_CODE === '00000000') return cognitoRefusal('CodeMismatchException', 'Invalid code');
    if (call.target === 'RespondToAuthChallenge') return { body: tokenAnswerMake({ amr: ['email_otp'] }) };
    if (call.target === 'SignUp') return { body: { UserConfirmed: false, CodeDeliveryDetails: { Destination: 'a***' } } };
    return { status: 400, body: { __type: 'Unexpected' } };
  };
}

test('the form signs a person in by a code sent to the address, where the pool offers it', async () => {
  await fetchRun(cognitoAnswerOf(), async (callList) => {
    const authStore = authStoreMake();
    const model = new AuthSignInModel({ provider: PROVIDER, authStore });
    await tick();
    assert.deepEqual(model.wayList, ['password', 'emailCode']);
    assert.equal(model.isEmailCodeOffered, true);
    assert.equal(model.isPasswordShown, true);
    model.fieldSet('userName', 'ada@example.com');
    await model.run(() => model.emailCodeStart());
    assert.equal(model.step, 'emailCode');
    assert.equal(model.emailDestination, 'a***@e***.com');
    // a wrong code: the step stays, said why
    model.fieldSet('code', '00000000');
    await model.submit();
    assert.equal(model.step, 'emailCode');
    assert.equal(model.message, 'The code is not right.');
    model.fieldSet('code', '12345678');
    await model.submit();
    assert.equal(authStore.doneList.length, 1);
    assert.equal(authStore.doneList[0].session.identity.userName, 'ada@example.com');
    assert.deepEqual(callList.filter((call) => call.target).map((call) => call.target), ['InitiateAuth', 'RespondToAuthChallenge', 'RespondToAuthChallenge']);
  });
});

test('a choice of the pool with a code by email is answered; without one the form asks the password', async () => {
  await fetchRun(cognitoAnswerOf({ selectList: ['PASSWORD', 'PASSWORD_SRP', 'EMAIL_OTP'] }), async (callList) => {
    const model = new AuthSignInModel({ provider: PROVIDER, authStore: authStoreMake() });
    await tick();
    model.fieldSet('userName', 'ada@example.com');
    await model.run(() => model.emailCodeStart());
    assert.equal(model.step, 'emailCode');
    assert.deepEqual(callList.filter((call) => call.target).map((call) => [call.target, call.body.ChallengeResponses?.ANSWER ?? '']), [['InitiateAuth', ''], ['RespondToAuthChallenge', 'EMAIL_OTP']]);
  });
  await fetchRun(cognitoAnswerOf({ selectList: ['PASSWORD', 'PASSWORD_SRP'] }), async () => {
    // a place that lets in a code by email alone: still, this account is asked its password
    const model = new AuthSignInModel({ provider: PROVIDER, authStore: authStoreMake(), wayList: ['emailCode'] });
    await tick();
    assert.equal(model.isPasswordShown, false);
    model.fieldSet('userName', 'ada@example.com');
    await model.submit();
    assert.equal(model.step, 'credential');
    assert.equal(model.isPasswordAsked, true);
    assert.equal(model.isPasswordShown, true);
    assert.match(model.message, /signs in with its password, then the code of its authenticator app/);
    // another account typed: whether a code lets it in is asked again
    model.fieldSet('userName', 'bob@example.com');
    assert.equal(model.isPasswordShown, false);
  });
});

test('a place offers only the ways it lets in', async () => {
  await fetchRun(cognitoAnswerOf(), async () => {
    const provider = { ...PROVIDER, config: { ...CONFIG, federated: { domain: 'auth.example', clientId: 'client-fed', providerList: [{ id: 'Google', way: 'google', label: 'Google' }] } } };
    const model = new AuthSignInModel({ provider, authStore: authStoreMake(), wayList: ['password'] });
    await tick();
    assert.deepEqual(model.wayList, ['password']);
    assert.deepEqual(model.federatedList, []);
    assert.equal(model.isEmailCodeOffered, false);
    const open = new AuthSignInModel({ provider, authStore: authStoreMake() });
    await tick();
    assert.deepEqual(open.federatedList.map((one) => one.id), ['Google']);
  });
});

test('registering without a password: no password asked, the way said, through the sign-up client', async () => {
  await fetchRun(cognitoAnswerOf(), async (callList) => {
    // the policy cv offers registering without a password alone
    const model = new AuthSignInModel({ provider: PROVIDER, authStore: authStoreMake(), intent: 'signUp', policy: 'cv' });
    await tick();
    assert.equal(model.step, 'signUp');
    assert.deepEqual(model.signUpWayList, ['emailCode']);
    assert.equal(model.signUpWay, 'emailCode');
    model.fieldSet('email', 'Ada@Example.com');
    await model.submit();
    assert.equal(model.step, 'signUpSent');
    const signUp = callList.find((call) => call.target === 'SignUp');
    assert.equal(signUp.body.ClientId, 'client-signup');
    assert.equal('Password' in signUp.body, false);
    assert.deepEqual(signUp.body.ClientMetadata, { policy: 'cv', way: 'emailCode' });
    // the general policy offers both: a password unless the other is chosen
    const both = new AuthSignInModel({ provider: PROVIDER, authStore: authStoreMake(), intent: 'signUp' });
    await tick();
    assert.equal(both.signUpWay, 'password');
    both.fieldSet('signUpWayChosen', 'emailCode');
    assert.equal(both.signUpWay, 'emailCode');
  });
});

test('the link of a confirmation email is confirmed through the sign-up client', async () => {
  await fetchRun((call) => {
    if (call.url === 'https://account.example.com/status') return { body: { code: 0, message: '', data: STATUS } };
    return { body: {} };
  }, async (callList) => {
    const result = await authKindCognito.returnTake({ provider: PROVIDER, data: { type: 'confirm', clientId: 'client-1', userName: 'ada@example.com', code: '123456' } });
    assert.equal(result.code, 0);
    assert.match(result.data.notice.text, /by a code sent to your address/);
    const confirm = callList.find((call) => call.target === 'ConfirmSignUp');
    assert.equal(confirm.body.ClientId, 'client-signup');
    // a link naming the sign-up client is this provider's too; another client is not
    assert.equal((await authKindCognito.returnTake({ provider: PROVIDER, data: { type: 'confirm', clientId: 'client-signup', userName: 'a', code: '1' } })).code, 0);
    assert.equal((await authKindCognito.returnTake({ provider: PROVIDER, data: { type: 'confirm', clientId: 'client-other', userName: 'a', code: '1' } })).code, -3);
  });
});
