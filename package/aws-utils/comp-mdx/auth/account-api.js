// The client of the account service (contract: doc/auth-contract.md#the-account-service): the
// backend beside a Cognito user pool through which an account admin issues, changes and revokes
// accounts, a person asks for one, and a signed-in person reads who they are to our services.
//
// every call answers { code, message, data } and nothing else at the top level, with the codes of
// the contract; -9 when the service was not reached. an answer AWS gives itself (a 401 of the
// authorizer, a 429) is turned into that shape here. token: the access token of the session (the auth layer's credential).
//
// the routes of an account (/me, /admin) are asked by a person signed in and never through a link
// (@react-doc/backend_remote/account-link/doc/README.md#what-holds-for-a-link). token may be the
// credential itself, { token, tokenType }: one that is no bearer token (the credential of a link)
// is refused here with -8, and nothing is sent.

const CODE_AUTH_REQUIRED = -7;
const CODE_NOT_ALLOWED = -8;
const CODE_UNREACHABLE = -9;

async function accountCall(config, method, route, { body, token } = {}) {
  const url = String(config?.accountApiUrl ?? '').replace(/\/+$/, '');
  if (!url) return { code: -1, data: null, message: 'the auth provider names no account service (metadata.auth.accountApiUrl)' };
  const headerMap = {};
  // a credential handed whole says what it is: only the token of a person signed in is sent
  const credential = token && typeof token === 'object' ? token : undefined;
  if (credential && String(credential.tokenType ?? 'Bearer') !== 'Bearer') {
    return { code: CODE_NOT_ALLOWED, data: { reason: 'linkNotAllowed' }, message: 'a link reaches nothing of the account itself' };
  }
  const tokenText = credential ? String(credential.token ?? '') : token;
  if (tokenText) headerMap.Authorization = `Bearer ${tokenText}`;
  const init = { method, headers: headerMap, cache: 'no-store' };
  if (method === 'POST') {
    headerMap['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body ?? {});
  }
  let response;
  try {
    response = await fetch(`${url}${route}`, init);
  } catch (error) {
    return { code: CODE_UNREACHABLE, data: null, message: `the account service was not reached (${String(error?.message ?? error)})` };
  }
  const payload = await response.json().catch(() => undefined);
  if (!payload || typeof payload.code !== 'number') {
    // an answer AWS gave itself, before the code of the service ran: turned into the one shape by its status
    if (response.status === 401) return { code: CODE_AUTH_REQUIRED, message: 'the account service did not accept the session: sign in again', data: null };
    if (response.status === 403) return { code: -8, message: 'the account service refused the request', data: null };
    if (response.status === 429) return { code: -10, message: 'too many requests: wait a while and try again', data: null };
    return { code: -1, message: `the account service answered ${response.status} without a result`, data: null };
  }
  return { code: payload.code, message: String(payload.message ?? ''), data: payload.data ?? null };
}

// ---------- for everyone ----------

export const accountStatusGet = (config) => accountCall(config, 'GET', '/status');

// what the status says of how the pool signs people in and registers them: { wayList, clientIdSignUp }
//   wayList          the ways a person signs in by (password always; emailCode, google where it has them)
//   clientIdSignUp   the app client a page registers with (SignUp, ConfirmSignUp, ResendConfirmationCode):
//                    auth.signUpClientId, else the provider's own
export function accountAuthOfStatusRead(config, status) {
  const auth = status?.code === 0 ? status.data?.auth : undefined;
  const wayList = Array.isArray(auth?.wayList) ? auth.wayList.map(String) : ['password', ...((config?.federated?.providerList ?? []).map((one) => one.way).filter(Boolean))];
  return { wayList, clientIdSignUp: String(auth?.signUpClientId || config?.clientId || '') };
}

export const accountRegisterRequest = (config, { email, name, note }) => accountCall(config, 'POST', '/register/request', { body: { email, name, note } });

// what a link of an account opens, asked by the page it opened (no account, no credential):
// data { link: { linkId, app, permissionList, permission, state, timeExpire, timeExpireMs },
// account: { userId, userName, name }, roleList }; -7 with data.reason (linkUnknown, linkRevoked,
// linkExpired, accountDisabled) for one that opens nothing
export const accountLinkOpen = (config, token) => accountCall(config, 'POST', '/link/open', { body: { token } });

// ---------- for a signed-in person ----------

export const accountMeGet = (config, token) => accountCall(config, 'GET', '/me', { token });

export const accountMeNameSet = (config, token, name) => accountCall(config, 'POST', '/me/name/set', { token, body: { name } });

// the account signed in takes what a named sign-up policy gives (its roles):
// data { policy, roleList, roleGivenList }; -8 signUpRefused (data.refusal says why), -3 no such policy
export const accountPolicyTake = (config, token, policy) => accountCall(config, 'POST', '/me/policy/take', { token, body: { policy } });

// the links of the account signed in (account-link.js makes the link api of them): route is
// list | create | set | revoke | remove
export const accountMeLinkPost = (config, token, route, body) => accountCall(config, 'POST', `/me/link/${route}`, { token, body });

// the authenticator for apps of the account signed in (doc/auth-contract.md#the-authenticator-for-apps):
//   start     {}          -> { secret, uri }    a new secret, not the account's yet (shown as a QR code)
//   confirm   { code }    -> { user }           the secret becomes the account's; this session passed it
//   check     { code }    -> { user, session }  this session passed it (a step-up)
//   remove    {}          -> { user }           the account has none any more
// -8 authenticatorProofRequired (data.factorList: what the session passes first), -1 codeMismatch | authenticatorNone,
// -10 authenticatorAttempt (too many wrong codes for a while)
export const accountAuthenticatorPost = (config, token, route, body = {}) => accountCall(config, 'POST', `/me/authenticator/${route}`, { token, body });

// ---------- for an account admin ----------

export const accountAdminGet = (config, token, route) => accountCall(config, 'GET', `/admin/${route}`, { token });

export const accountAdminPost = (config, token, route, body) => accountCall(config, 'POST', `/admin/${route}`, { token, body });
