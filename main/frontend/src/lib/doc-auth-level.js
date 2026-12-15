// The level of a session as the page reads a refusal of it (design:
// doc_page_impl_auth.md#a-second-factor-asked-of-a-session). A backend may ask more of a session than
// who it is: that it began a certain way, and that it passed a second factor (what an app asks:
// @react-doc/backend_remote/config/doc/README.md#apps; an account an admin requires MFA of; a rule of a
// service). What it answers a session that does not meet it is one of four refusals, said alike by
// every service:
//
//   -7 wayNotAllowed       the session began a way that is not let in there     data: wayList, way, app?
//   -7 mfaStepUpRequired   a second factor the session can pass now (a code)     data: factorList, way,
//   -7 mfaSignInRequired   only signing in again passes it                             isAuthenticatorSet,
//   -8 mfaSetupRequired    the account has nothing it could pass: set one up           isAuthenticatorAtSignIn, app?
//
// Pure: a refusal is read here; the auth layer takes it (levelRefusalTake), and the kind of the
// provider asks the person what passes it. A refusal of a LINK is none of these (linkMfaRequired):
// a link never steps up.

export const AUTH_LEVEL_REASON_WAY = 'wayNotAllowed';
export const AUTH_LEVEL_REASON_STEP_UP = 'mfaStepUpRequired';
export const AUTH_LEVEL_REASON_SIGN_IN = 'mfaSignInRequired';
export const AUTH_LEVEL_REASON_SETUP = 'mfaSetupRequired';
export const AUTH_LEVEL_REASON_LIST = [AUTH_LEVEL_REASON_WAY, AUTH_LEVEL_REASON_STEP_UP, AUTH_LEVEL_REASON_SIGN_IN, AUTH_LEVEL_REASON_SETUP];

// how a session may have begun, and the second factors it may pass (the names every service uses)
export const AUTH_WAY_LIST = ['password', 'emailCode', 'google'];
export const AUTH_FACTOR_LIST = ['authenticator', 'emailCode'];
// what counts as the second factor where a refusal names none
const FACTOR_LIST_DEFAULT = ['authenticator'];

const CODE_SIGN_IN = -7;
const CODE_NOT_ALLOWED = -8;

const listRead = (value) => (Array.isArray(value) ? value.map(String).filter(Boolean) : []);

// what a refusal of the level of a session says, every key present; undefined for an answer that is
// no such refusal (a success, another reason, a code that is neither -7 nor -8)
//   -> { reason, code, message, factorList, way, wayList, isAuthenticatorSet, isAuthenticatorAtSignIn, app }
export function authLevelRefusalRead(result) {
  const code = Number(result?.code);
  if (code !== CODE_SIGN_IN && code !== CODE_NOT_ALLOWED) return undefined;
  const data = result?.data && typeof result.data === 'object' ? result.data : {};
  const reason = String(data.reason ?? '');
  if (!AUTH_LEVEL_REASON_LIST.includes(reason)) return undefined;
  const factorList = listRead(data.factorList);
  return {
    reason,
    code,
    message: String(result?.message ?? ''),
    factorList: reason === AUTH_LEVEL_REASON_WAY ? factorList : factorList.length > 0 ? factorList : [...FACTOR_LIST_DEFAULT],
    way: String(data.way ?? ''),
    wayList: listRead(data.wayList),
    isAuthenticatorSet: data.isAuthenticatorSet === true,
    isAuthenticatorAtSignIn: data.isAuthenticatorAtSignIn === true,
    app: String(data.app ?? ''),
  };
}

export function authLevelRefusalIs(result) {
  return authLevelRefusalRead(result) !== undefined;
}

// what a refusal is told from another by: a person who turned away the step-up of one is not asked
// it again at once, and is asked the next one
export function authLevelRefusalKeyGet(refusal) {
  if (!refusal) return '';
  return [refusal.reason, refusal.app, [...refusal.factorList].sort().join(','), [...refusal.wayList].sort().join(',')].join('|');
}

// a way a session begins, in the words a person reads
export const AUTH_WAY_WORD_BY_ID = {
  password: 'the password',
  emailCode: 'a code sent to the address',
  google: 'Google',
};

export function authWayListText(wayList) {
  const wordList = listRead(wayList).map((way) => AUTH_WAY_WORD_BY_ID[way] ?? way);
  if (wordList.length <= 1) return wordList[0] ?? '';
  return `${wordList.slice(0, -1).join(', ')} or ${wordList[wordList.length - 1]}`;
}

// who asks, in a sentence: the app, else what answered
function askerText(refusal) {
  return refusal.app ? `The app ${refusal.app}` : 'This service';
}

// what a page says of a refusal of the level, in plain words, where it shows it instead of asking
// at once (a place that offers a button to do it): '' for an answer that is none
export function authLevelRefusalTextGet(result) {
  const refusal = result?.reason && AUTH_LEVEL_REASON_LIST.includes(result.reason) && Array.isArray(result.factorList) ? result : authLevelRefusalRead(result);
  if (!refusal) return '';
  const asker = askerText(refusal);
  if (refusal.reason === AUTH_LEVEL_REASON_WAY) {
    const wayText = authWayListText(refusal.wayList);
    return wayText ? `${asker} lets you in only when you signed in with ${wayText}: sign in again that way.` : `${asker} does not let in the way you signed in: sign in again another way.`;
  }
  if (refusal.reason === AUTH_LEVEL_REASON_STEP_UP) return `${asker} asks a second code of this session: enter one to go on.`;
  if (refusal.reason === AUTH_LEVEL_REASON_SIGN_IN) return `${asker} asks the code of your authenticator app at sign-in: sign in again, with the password and the code.`;
  return `${asker} asks a second code, and your account has nothing to give one with yet: set up an authenticator app.`;
}

// the words of the button that does what a refusal asks, where a page offers one
export function authLevelActionLabelGet(result) {
  const refusal = result?.reason && Array.isArray(result.factorList) ? result : authLevelRefusalRead(result);
  if (!refusal) return '';
  if (refusal.reason === AUTH_LEVEL_REASON_STEP_UP) return 'Enter a code…';
  if (refusal.reason === AUTH_LEVEL_REASON_SETUP) return 'Set up…';
  return 'Sign in again…';
}
