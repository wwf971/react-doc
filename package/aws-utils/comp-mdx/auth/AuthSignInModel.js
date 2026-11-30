import { makeAutoObservable, runInAction } from 'mobx';
import {
  cognitoChallengeAnswer, cognitoPasswordForgot, cognitoPasswordForgotConfirm, cognitoSignIn, cognitoSignUp, cognitoSignUpResend, identityOfTokensGet,
} from './cognito-api.js';
import { accountRegisterRequest, accountStatusGet } from './account-api.js';
import { federatedBegin, federatedProviderList } from './cognito-federated.js';

// The state of one sign-in form of the kind cognito (contract: doc/auth-contract.md
// #signing-in-inside-the-page, #registering-inside-the-page). The form draws it (AuthSignIn.jsx),
// in the dialog of the page or inline, and asks it for every step; when Cognito answers tokens it
// tells the auth layer.
//
//   step   credential        user name and password
//          passwordNew       the first sign-in of an issued account: the temporary password replaced
//          mfa               the 6 digits of the authenticator app
//          forgot            a forgotten password: the user name, to send a code to its email
//          forgotConfirm     the code and a new password
//          signUp            registering: the email, a name, a password
//          signUpSent        the email that confirms the address was sent: open its link (or have it sent again)
//          request           asking for an account: email, name, a note for the account admin
//          requestDone       the request was sent
//
// What the form offers beside signing in is what the deployment offers, read from the account
// service (GET /status signUp: the ways a person may register in, whether one may ask for an
// account) and from the provider (federated: the identity providers of the pool).
//
// The place a form stands at may say two things of registering (the auth layer hands them over):
//   policy            the named sign-up policy a person registers under there (the way in of a
//                     product): what is offered is then what THAT policy offers
//                     (signUp.policyByName of the status), and a registration names it
//   isSignUpOffered   false: nobody registers at this place, whatever the deployment offers
const EMAIL_REGEX = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export class AuthSignInModel {
  provider;
  authStore;
  step = 'credential';
  userName = '';
  password = '';
  passwordNew = '';
  passwordNewRepeat = '';
  code = '';
  email = '';
  name = '';
  note = '';
  // the session stays in this browser after it is closed (localStorage); else it lasts while this tab does
  isKept = false;
  isPending = false;
  message = '';
  isError = false;
  // the challenge Cognito asked last: { name, session, userName, parameters }
  challenge = undefined;
  // what the account service says of registering (GET /status signUp), once it answered:
  // { mode, wayList, isRequestOffered }. undefined: not asked yet, or no account service
  signUpStatus = undefined;
  // what the place of the form says of registering: the named sign-up policy, and whether anybody registers there
  policy = '';
  isSignUpAllowed = true;
  // another identity provider the page is being left for (its id), so its button says so
  federatedPending = '';

  constructor({ provider, authStore, intent = 'signIn', notice, policy = '', isSignUpOffered = true }) {
    this.provider = provider;
    this.authStore = authStore;
    this.policy = String(policy ?? '');
    this.isSignUpAllowed = isSignUpOffered !== false;
    makeAutoObservable(this, { provider: false, authStore: false });
    if (intent === 'signUp' && this.isSignUpAllowed) this.step = 'signUp';
    if (notice) this.noticeApply(notice);
    void this.statusLoad();
  }

  get config() {
    return this.provider.config;
  }

  // whether a person may ask an account admin for an account (the account service says so; while
  // it has not answered, a provider naming one is taken to offer it, as before it said)
  get isRequestOffered() {
    // a request is for an account of the deployment at large: not what a place of its own policy asks for
    if (!this.config.accountApiUrl || this.policy || !this.isSignUpAllowed) return false;
    return this.signUpStatus ? this.signUpStatus.isRequestOffered : true;
  }

  // whether a person may register with an email and a password, at this place
  get isSignUpOffered() {
    return this.isSignUpAllowed && Boolean(this.signUpStatus?.wayList?.includes('password'));
  }

  // the identity providers a person may sign in through: [{ id, way, label }]. an account that
  // has one signs in through it whatever the sign-up policy says, so they are offered whenever
  // the pool has them
  get federatedList() {
    return federatedProviderList(this.config);
  }

  async statusLoad() {
    if (!this.config.accountApiUrl) return;
    const result = await accountStatusGet(this.config);
    runInAction(() => {
      if (result.code !== 0) return;
      const signUp = result.data?.signUp;
      // the policy of this place: the named one (none such: nobody registers), else the general one
      const policy = this.policy ? signUp?.policyByName?.[this.policy] ?? { mode: 'closed', wayList: [] } : signUp;
      this.signUpStatus = {
        mode: String(policy?.mode ?? 'closed'),
        wayList: Array.isArray(policy?.wayList) ? policy.wayList.map(String) : [],
        isRequestOffered: Boolean(signUp?.isRequestOffered ?? result.data?.isRegisterRequestOffered),
      };
      // a form that opened to register, where registering is not offered: signing in is what is left
      if (this.step === 'signUp' && !this.isSignUpOffered) {
        this.stepSet('credential');
        this.messageSet(this.isRequestOffered ? 'Nobody registers here by themselves: ask for an account.' : 'Nobody registers here by themselves: an account is issued by an account admin.');
      }
    });
  }

  // what a return to the page left to say (the auth layer hands it over): a confirmed address,
  // or why another identity provider did not sign the person in
  noticeApply(notice) {
    if (!notice) return;
    if (notice.intent === 'signUp') this.stepSet('signUp');
    else if (this.step !== 'credential') this.stepSet('credential');
    for (const [key, value] of Object.entries(notice.field ?? {})) if (key in this) this[key] = String(value ?? '');
    this.messageSet(notice.text, notice.isError === true);
  }

  // where a confirmation email leads back to, and where another identity provider sends the
  // person back: this page as it is open now
  get returnUrl() {
    const href = globalThis.location?.href ?? '';
    try {
      const url = new URL(href);
      return `${url.origin}${url.pathname}`;
    } catch {
      return '';
    }
  }

  fieldSet(key, value) {
    this[key] = value;
  }

  stepSet(step) {
    this.step = step;
    this.message = '';
    this.isError = false;
    this.code = '';
    this.passwordNew = '';
    this.passwordNewRepeat = '';
  }

  messageSet(message, isError = false) {
    this.message = message;
    this.isError = isError;
  }

  // the two new passwords agree and are not empty: '' when they do, else what is wrong
  get passwordNewProblem() {
    if (!this.passwordNew) return 'Type the new password.';
    if (this.passwordNew !== this.passwordNewRepeat) return 'The two passwords are not the same.';
    return '';
  }

  // the main button of the step in hand
  async submit() {
    if (this.isPending) return;
    const run = {
      credential: () => this.signIn(),
      passwordNew: () => this.passwordNewSend(),
      mfa: () => this.mfaSend(),
      forgot: () => this.forgotSend(),
      forgotConfirm: () => this.forgotConfirmSend(),
      signUp: () => this.signUpSend(),
      signUpSent: () => this.signUpResend(),
      request: () => this.requestSend(),
    }[this.step];
    if (!run) return;
    this.isPending = true;
    this.messageSet('');
    try {
      await run();
    } finally {
      runInAction(() => {
        this.isPending = false;
      });
    }
  }

  // tokens or a challenge, taken as the next step
  answerTake(result) {
    if (result.code !== 0) {
      // an account admin reset the password: the reset sent a code already, so the step asking for
      // it opens at once instead of sending a second one
      if (result.data?.errorType === 'PasswordResetRequiredException') {
        this.password = '';
        this.stepSet('forgotConfirm');
      }
      // an account whose address is not confirmed yet: the email is what is left, and can be sent again
      if (result.data?.errorType === 'UserNotConfirmedException') {
        this.email = this.userName.trim().toLowerCase();
        this.stepSet('signUpSent');
        this.messageSet(result.message);
        return;
      }
      this.messageSet(result.message, result.data?.errorType !== 'PasswordResetRequiredException');
      return;
    }
    if (result.data.tokens) {
      const tokens = result.data.tokens;
      this.password = '';
      this.authStore.signInDone(this.provider.ref, {
        data: tokens, identity: identityOfTokensGet(tokens), timeExpire: tokens.timeExpire, keep: this.isKept ? 'local' : 'session',
      });
      return;
    }
    const challenge = result.data.challenge;
    this.challenge = challenge;
    if (challenge.name === 'NEW_PASSWORD_REQUIRED') this.stepSet('passwordNew');
    else if (challenge.name === 'SOFTWARE_TOKEN_MFA') this.stepSet('mfa');
    else this.messageSet(`Cognito asks for a step this page does not offer (${challenge.name}).`, true);
  }

  async signIn() {
    if (!this.userName.trim() || !this.password) {
      this.messageSet('Type the user name and the password.', true);
      return;
    }
    const result = await cognitoSignIn(this.config, this.userName.trim(), this.password);
    runInAction(() => this.answerTake(result));
  }

  async passwordNewSend() {
    if (this.passwordNewProblem) {
      this.messageSet(this.passwordNewProblem, true);
      return;
    }
    const result = await cognitoChallengeAnswer(this.config, this.challenge, { NEW_PASSWORD: this.passwordNew });
    runInAction(() => this.answerTake(result));
  }

  async mfaSend() {
    if (!/^\d{6}$/.test(this.code.trim())) {
      this.messageSet('The code is the 6 digits the authenticator app shows.', true);
      return;
    }
    const result = await cognitoChallengeAnswer(this.config, this.challenge, { SOFTWARE_TOKEN_MFA_CODE: this.code.trim() });
    runInAction(() => this.answerTake(result));
  }

  async forgotSend() {
    if (!this.userName.trim()) {
      this.messageSet('Type the user name of the account.', true);
      return;
    }
    const result = await cognitoPasswordForgot(this.config, this.userName.trim());
    runInAction(() => {
      if (result.code !== 0) this.messageSet(result.message, true);
      else {
        this.stepSet('forgotConfirm');
        this.messageSet('A code was sent to the email of the account.');
      }
    });
  }

  async forgotConfirmSend() {
    if (!this.code.trim()) {
      this.messageSet('Type the code of the email.', true);
      return;
    }
    if (this.passwordNewProblem) {
      this.messageSet(this.passwordNewProblem, true);
      return;
    }
    const result = await cognitoPasswordForgotConfirm(this.config, this.userName.trim(), this.code.trim(), this.passwordNew);
    runInAction(() => {
      if (result.code !== 0) this.messageSet(result.message, true);
      else {
        this.password = '';
        this.stepSet('credential');
        this.messageSet('The password was changed: sign in with it.');
      }
    });
  }

  // registering: an account of the address, with the password chosen. the email of its
  // confirmation link is sent by Cognito; the account is used once the link was opened
  async signUpSend() {
    const email = this.email.trim().toLowerCase();
    if (!EMAIL_REGEX.test(email)) {
      this.messageSet('Type the email address of the account.', true);
      return;
    }
    if (this.passwordNewProblem) {
      this.messageSet(this.passwordNewProblem, true);
      return;
    }
    const result = await cognitoSignUp(this.config, { email, password: this.passwordNew, name: this.name.trim(), returnUrl: this.returnUrl, policy: this.policy });
    runInAction(() => {
      if (result.code !== 0) {
        this.messageSet(result.message, true);
        return;
      }
      this.email = email;
      // what the person signs in with once the address is confirmed
      this.userName = email;
      if (result.data.isConfirmed) {
        this.stepSet('credential');
        this.messageSet('The account is made: sign in with it.');
        return;
      }
      this.stepSet('signUpSent');
    });
  }

  // the email that confirms the address, sent again
  async signUpResend() {
    const email = this.email.trim().toLowerCase();
    if (!email) {
      this.stepSet('credential');
      return;
    }
    const result = await cognitoSignUpResend(this.config, email, this.returnUrl);
    runInAction(() => {
      if (result.code !== 0) this.messageSet(result.message, true);
      else this.messageSet('The email was sent again.');
    });
  }

  // the page is left for another identity provider (Google); the person comes back signed in
  async federatedStart(providerId) {
    if (this.isPending || this.federatedPending) return;
    this.federatedPending = providerId;
    this.messageSet('');
    const result = await federatedBegin({ config: this.config, providerRef: this.provider.ref, providerId, keep: this.isKept ? 'local' : 'session' });
    if (result.code !== 0) {
      runInAction(() => {
        this.federatedPending = '';
        this.messageSet(result.message, true);
      });
    }
  }

  async requestSend() {
    if (!EMAIL_REGEX.test(this.email.trim())) {
      this.messageSet('Type the email the account is for.', true);
      return;
    }
    const result = await accountRegisterRequest(this.config, { email: this.email.trim(), name: this.name.trim(), note: this.note.trim() });
    runInAction(() => {
      if (result.code !== 0) this.messageSet(result.message, true);
      else this.stepSet('requestDone');
    });
  }
}
