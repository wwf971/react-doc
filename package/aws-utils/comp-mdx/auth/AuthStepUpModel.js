import { makeAutoObservable, runInAction } from 'mobx';
import { accountAuthenticatorPost } from './account-api.js';
import { cognitoChallengeAnswer, cognitoSignOut, cognitoStepUpByEmailCode, identityOfTokensGet } from './cognito-api.js';
import { stepUpPlanGet, stepUpProofChoiceGet } from './step-up-plan.js';

// The state of one step-up of the kind cognito (contract: doc/auth-contract.md#what-an-app-asks,
// #the-authenticator-for-apps): what a backend asked of the session signed in (a second code, a way to
// have begun by), and the steps that pass it. The auth layer opens it in the step-up dialog of the page
// (levelRefusalTake) and draws it with AuthStepUp.jsx; it says the layer when the session passed
// (stepUpDone), and gives the layer the new session a code by email made (sessionReplace).
//
//   step   choose              more than one thing passes it: the person picks one
//          authenticatorCode   the 6 digits of the authenticator for apps -> POST /me/authenticator/check
//          emailSend           a code is to be sent to the address (sent on a click, never by itself)
//          emailCode           the code of the email -> the pool answers new tokens: a session of its own
//          setupLoading        a new key asked of the account service (POST /me/authenticator/start)
//          setupScan           the key as a QR code and as text; the first code of the app (/confirm)
//          setupFailed         the key was not given (said why): asked again on a click
//          signIn              signing in again is what passes it (the sign-in dialog, the ways let in)
//          done                passed: the dialog closes, and what was refused is asked again
//
// Setting up asks more than the password: the account service answers -8 authenticatorProofRequired,
// and the code it names (by email, or of the authenticator the account has) is asked first; the setup
// goes on after it (then: 'setup').

const CONSUMER = { kind: 'component', id: 'aws-utils.step-up', label: 'Second code of the session' };

const CODE_APP_REGEX = /^\d{6}$/;
const CODE_EMAIL_REGEX = /^\d{6,8}$/;

// what the account service answered a code with, in words
export function stepUpAnswerText(result) {
  const reason = String(result?.data?.reason ?? '');
  if (result?.code === -1 && reason === 'codeMismatch') return 'The code is not right: type the one the app shows now.';
  if (result?.code === -1 && reason === 'authenticatorNone') return 'Your account has no authenticator app for apps any more: set one up.';
  if (result?.code === -10) return 'Too many wrong codes: wait a few minutes, then try again.';
  if (result?.code === -7 && !reason) return 'The session ended: sign in again.';
  return String(result?.message ?? '') || 'The account service did not take it.';
}

export class AuthStepUpModel {
  provider;
  authStore;
  refusal;
  plan;
  // why it was opened, said above it by the dialog (the account view: "Removing it asks its code first")
  reason = '';
  step = 'choose';
  code = '';
  isPending = false;
  message = '';
  isError = false;
  // what the step says it is for ('' : what the plan says)
  note = '';
  // the code of the email: the challenge it answers, and where it went (masked by Cognito)
  emailChallenge = undefined;
  emailDestination = '';
  // the authenticator for apps being set up: its key, and what an app reads from the QR code
  secret = '';
  uri = '';
  // what is done once a proof the account service asked first is passed: 'setup' | ''
  then = '';

  constructor({ provider, authStore, refusal, reason = '' }) {
    this.provider = provider;
    this.authStore = authStore;
    this.refusal = refusal ?? {};
    this.reason = String(reason ?? '');
    this.plan = stepUpPlanGet(this.refusal);
    makeAutoObservable(this, { provider: false, authStore: false, refusal: false, plan: false });
    // one thing passes it: its step at once. a code is sent to the address on a click only, and
    // signing in again is a click of the person too
    const choiceList = this.plan.choiceList;
    if (choiceList.length === 1) {
      const only = choiceList[0].id;
      if (only === 'authenticator') this.step = 'authenticatorCode';
      else if (only === 'emailCode') this.step = 'emailSend';
      else if (only === 'signIn') this.step = 'signIn';
      else if (only === 'setup') void this.setupStart();
    }
  }

  get ref() {
    return this.provider.ref;
  }

  get config() {
    return this.provider.config;
  }

  get title() {
    return this.plan.title;
  }

  get isChoiceOffered() {
    return this.plan.choiceList.length > 1;
  }

  // the ways the sign-in again lets in: what the refusal said, else any
  get signInWayList() {
    return this.plan.choiceList.find((choice) => choice.id === 'signIn')?.wayList ?? [];
  }

  fieldSet(key, value) {
    this[key] = value;
  }

  messageSet(message, isError = false) {
    this.message = message;
    this.isError = isError;
  }

  stepSet(step, note = '') {
    this.step = step;
    this.note = note;
    this.code = '';
    this.messageSet('');
  }

  // back to what passes it, when more than one thing does
  back() {
    this.then = '';
    this.emailChallenge = undefined;
    this.stepSet('choose');
  }

  async choose(id) {
    if (this.isPending) return;
    if (id === 'authenticator') this.stepSet('authenticatorCode');
    else if (id === 'emailCode') await this.run(() => this.emailSend());
    else if (id === 'setup') await this.setupStart();
    else if (id === 'signIn') this.stepSet('signIn');
  }

  // the main button of the step in hand
  async submit() {
    if (this.isPending) return;
    const run = {
      authenticatorCode: () => this.authenticatorCheck(),
      emailSend: () => this.emailSend(),
      emailCode: () => this.emailCodeSend(),
      setupScan: () => this.setupConfirm(),
      setupFailed: () => this.setupStart(),
      signIn: () => this.signIn(),
    }[this.step];
    if (run) await this.run(run);
  }

  async run(work) {
    this.isPending = true;
    this.messageSet('');
    try {
      await work();
    } finally {
      runInAction(() => {
        this.isPending = false;
      });
    }
  }

  // the session passed what was asked: the layer sends the refused requests again
  passed() {
    this.step = 'done';
    this.authStore.stepUpDone(this.ref);
  }

  tokenGet() {
    return this.authStore.credentialGet(this.ref, { consumer: CONSUMER });
  }

  // ---------- the authenticator for apps ----------

  async authenticatorCheck() {
    const code = this.code.trim();
    if (!CODE_APP_REGEX.test(code)) {
      this.messageSet('The code is the 6 digits the authenticator app shows.', true);
      return;
    }
    const credential = await this.tokenGet();
    const result = credential.code === 0 ? await accountAuthenticatorPost(this.config, credential.data.token, 'check', { code }) : credential;
    if (result.code !== 0) {
      runInAction(() => {
        this.code = '';
        this.messageSet(stepUpAnswerText(result), true);
      });
      return;
    }
    if (this.then === 'setup') {
      this.then = '';
      await this.setupStart();
      return;
    }
    runInAction(() => this.passed());
  }

  // ---------- a code sent to the address ----------

  // the pool sends a code to the address of the account: asked of the session that is signed in
  async emailSend() {
    const credential = await this.tokenGet();
    if (credential.code !== 0) {
      runInAction(() => this.messageSet(credential.message, true));
      return;
    }
    const session = this.authStore.sessionGet(this.ref);
    const tokens = session.data;
    const userName = session.identity?.userName || identityOfTokensGet(tokens).userName;
    const result = await cognitoStepUpByEmailCode(this.config, tokens, userName);
    runInAction(() => {
      if (result.code !== 0) {
        this.messageSet(result.message, true);
        return;
      }
      if (result.data.tokens) {
        void this.sessionTake(result.data.tokens);
        return;
      }
      const challenge = result.data.challenge;
      if (challenge?.name !== 'EMAIL_OTP') {
        this.messageSet(`Cognito asks for a step this page does not offer (${challenge?.name ?? 'none'}).`, true);
        return;
      }
      this.emailChallenge = challenge;
      this.emailDestination = String(challenge.parameters?.CODE_DELIVERY_DESTINATION ?? '');
      this.step = 'emailCode';
      this.code = '';
    });
  }

  async emailCodeSend() {
    const code = this.code.trim();
    if (!CODE_EMAIL_REGEX.test(code)) {
      this.messageSet('Type the code of the email: its digits only.', true);
      return;
    }
    if (!this.emailChallenge) {
      this.stepSet('emailSend');
      return;
    }
    const result = await cognitoChallengeAnswer(this.config, this.emailChallenge, { EMAIL_OTP_CODE: code });
    if (result.code !== 0) {
      runInAction(() => {
        this.code = '';
        this.messageSet(result.message, true);
      });
      return;
    }
    if (!result.data.tokens) {
      // a wrong code may be answered with the same challenge again: typed once more
      runInAction(() => {
        if (result.data.challenge?.name === 'EMAIL_OTP') this.emailChallenge = result.data.challenge;
        this.code = '';
        this.messageSet('The code was not taken: type it again, or send a new one.', true);
      });
      return;
    }
    await this.sessionTake(result.data.tokens);
  }

  // the tokens of the step-up are a session of its own: the layer keeps them in the place of the
  // session before, whose refresh token is revoked. what follows: the setup that asked for it, or done
  async sessionTake(tokens) {
    const before = this.authStore.sessionGet(this.ref).data;
    const isReplaced = this.authStore.sessionReplace(this.ref, { data: tokens, identity: identityOfTokensGet(tokens), timeExpire: tokens.timeExpire });
    if (!isReplaced) {
      runInAction(() => this.messageSet('The session changed meanwhile: close this, and try again.', true));
      return;
    }
    if (before?.refreshToken && before.refreshToken !== tokens.refreshToken) {
      cognitoSignOut(this.config, before).catch(() => {});
    }
    runInAction(() => {
      this.emailChallenge = undefined;
    });
    if (this.then === 'setup') {
      this.then = '';
      await this.setupStart();
      return;
    }
    runInAction(() => this.passed());
  }

  // ---------- the authenticator for apps set up ----------

  async setupStart() {
    runInAction(() => this.stepSet('setupLoading'));
    const credential = await this.tokenGet();
    const result = credential.code === 0 ? await accountAuthenticatorPost(this.config, credential.data.token, 'start') : credential;
    runInAction(() => {
      if (result.code === 0) {
        this.secret = String(result.data?.secret ?? '');
        this.uri = String(result.data?.uri ?? '');
        this.stepSet('setupScan');
        return;
      }
      if (result.code === -8 && result.data?.reason === 'authenticatorProofRequired') {
        const proof = stepUpProofChoiceGet(result, this.refusal.way || 'password');
        this.then = proof ? 'setup' : '';
        if (proof === 'emailCode') this.stepSet('emailSend', 'Setting up an authenticator app asks more than the password: first, a code sent to your address, so it is set up only by whoever reads your email.');
        else if (proof === 'authenticator') this.stepSet('authenticatorCode', 'Your account has an authenticator app for apps already: enter its code first.');
        else this.stepSet('signIn', 'Setting up an authenticator app asks more than this session passed: sign in again, then set it up.');
        return;
      }
      this.stepSet(this.isChoiceOffered ? 'choose' : 'setupFailed');
      this.messageSet(stepUpAnswerText(result), true);
    });
  }

  async setupConfirm() {
    const code = this.code.trim();
    if (!CODE_APP_REGEX.test(code)) {
      this.messageSet('The code is the 6 digits the authenticator app shows.', true);
      return;
    }
    const credential = await this.tokenGet();
    const result = credential.code === 0 ? await accountAuthenticatorPost(this.config, credential.data.token, 'confirm', { code }) : credential;
    runInAction(() => {
      if (result.code !== 0) {
        this.code = '';
        this.messageSet(stepUpAnswerText(result), true);
        return;
      }
      this.secret = '';
      this.uri = '';
      this.passed();
    });
  }

  // ---------- signing in again ----------

  async signIn() {
    const reason = this.plan.says;
    const isSignedIn = await this.authStore.signInOpen(this.ref, { reason, wayList: this.signInWayList });
    if (isSignedIn) runInAction(() => this.passed());
  }
}
