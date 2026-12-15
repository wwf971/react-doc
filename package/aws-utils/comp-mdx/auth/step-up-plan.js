// What the step-up of the kind cognito offers a person for a refusal of the level of their session
// (contract: doc/auth-contract.md#what-an-app-asks; the refusal as the auth layer reads it:
// react-doc main/frontend/src/lib/doc-auth-level.js). Pure: the model of the dialog
// (AuthStepUpModel.js) does what the choice says.
//
//   stepUpPlanGet(refusal) -> { title, says, choiceList: [choice] }
//   choice   { id, label, note, wayList? }
//     authenticator   the code of the authenticator for apps      POST /me/authenticator/check
//     emailCode       a code sent to the address                   the pool's step-up (InitiateAuth USER_AUTH,
//                                                                  ACCESS_TOKEN, TARGET_ACR_VALUES loa:3)
//     setup           the authenticator for apps set up            POST /me/authenticator/start, then /confirm
//     signIn          signing in again, by one of wayList          the sign-in dialog of the page
//
// Only what the session can pass is offered: the authenticator for apps where it counts and is set,
// a code by email where it counts and the session began with the password (the pool steps up only
// that). The authenticator the pool asks at sign-in is passed by signing in again, never here.

const FACTOR_AUTHENTICATOR = 'authenticator';
const FACTOR_EMAIL_CODE = 'emailCode';
const WAY_PASSWORD = 'password';

const WAY_WORD_BY_ID = { password: 'the password', emailCode: 'a code sent to your address', google: 'Google' };

function wayListText(wayList) {
  const wordList = (wayList ?? []).map((way) => WAY_WORD_BY_ID[way] ?? way);
  if (wordList.length <= 1) return wordList[0] ?? '';
  return `${wordList.slice(0, -1).join(', ')} or ${wordList[wordList.length - 1]}`;
}

const CHOICE_AUTHENTICATOR = { id: 'authenticator', label: 'The code of my authenticator app', note: 'The 6 digits the app shows now.' };
const CHOICE_EMAIL_CODE = { id: 'emailCode', label: 'A code sent to my email', note: 'A code is sent to the address of your account.' };
const CHOICE_SETUP = { id: 'setup', label: 'Set up an authenticator app', note: 'Scan a QR code with an app on your phone; its codes are asked where a second code is needed.' };
const choiceSignInBuild = (wayList) => ({
  id: 'signIn',
  label: 'Sign in again',
  note: wayList.length > 0 ? `With ${wayListText(wayList)}.` : 'Another way than this session began by.',
  wayList,
});

// who asks, in a sentence
function askerText(refusal) {
  return refusal?.app ? `The app ${refusal.app}` : 'This service';
}

export function stepUpPlanGet(refusal) {
  const reason = String(refusal?.reason ?? '');
  const factorList = Array.isArray(refusal?.factorList) && refusal.factorList.length > 0 ? refusal.factorList : [FACTOR_AUTHENTICATOR];
  const way = String(refusal?.way ?? '');
  const asker = askerText(refusal);
  if (reason === 'wayNotAllowed') {
    const wayList = Array.isArray(refusal?.wayList) ? refusal.wayList : [];
    const wayText = wayListText(wayList);
    return {
      title: 'Sign in another way',
      says: wayText
        ? `${asker} lets you in only when you signed in with ${wayText}. Your session goes on where it was let in.`
        : `${asker} does not let in the way this session began. Your session goes on where it was let in.`,
      choiceList: [choiceSignInBuild(wayList)],
    };
  }
  if (reason === 'mfaSignInRequired') {
    return {
      title: 'Sign in again with your authenticator app',
      says: way === 'google'
        ? `${asker} asks the code of your authenticator app, which a sign-in through Google does not ask. Sign in with the password: the code of the app is asked after it.`
        : `${asker} asks the code of your authenticator app, and it is asked only at sign-in. Sign in again: the code of the app is asked after the password.`,
      choiceList: [choiceSignInBuild([WAY_PASSWORD])],
    };
  }
  if (reason === 'mfaStepUpRequired') {
    const choiceList = [];
    if (factorList.includes(FACTOR_AUTHENTICATOR) && refusal?.isAuthenticatorSet) choiceList.push(CHOICE_AUTHENTICATOR);
    if (factorList.includes(FACTOR_EMAIL_CODE) && way === WAY_PASSWORD) choiceList.push(CHOICE_EMAIL_CODE);
    // what the service said passes nothing the page knows: signing in again is what is left
    if (choiceList.length === 0) choiceList.push(choiceSignInBuild([WAY_PASSWORD]));
    return {
      title: 'Enter a second code',
      says: `${asker} asks a second code of this session. You stay signed in; once the code is taken, what you were doing goes on.`,
      choiceList,
    };
  }
  // mfaSetupRequired: the account has nothing the session could pass
  const choiceList = [];
  if (factorList.includes(FACTOR_AUTHENTICATOR)) choiceList.push(CHOICE_SETUP);
  // a code by email counts, and is asked only on top of the password
  if (factorList.includes(FACTOR_EMAIL_CODE) && way !== WAY_PASSWORD) {
    choiceList.push({ ...choiceSignInBuild([WAY_PASSWORD]), note: 'With the password: a code sent to your address can then be asked.' });
  }
  if (choiceList.length === 0) choiceList.push(choiceSignInBuild([WAY_PASSWORD]));
  return {
    title: 'Set up a second code',
    says: `${asker} asks a second code, and your account has nothing to give one with yet.`,
    choiceList,
  };
}

// what the account service asks before an authenticator for apps is set up, replaced or removed
// (-8 authenticatorProofRequired, data.factorList) -> the choice passed first: 'emailCode' (a session
// that began with the password: a code sent to the address), 'authenticator' (the one the account has),
// or '' (nothing the page can ask: sign in again)
export function stepUpProofChoiceGet(result, way = '') {
  const factorList = Array.isArray(result?.data?.factorList) ? result.data.factorList.map(String) : [];
  if (factorList.includes(FACTOR_AUTHENTICATOR)) return 'authenticator';
  if (factorList.includes(FACTOR_EMAIL_CODE) && (way === '' || way === WAY_PASSWORD)) return 'emailCode';
  return '';
}
