import { jwtClaimsRead, signUpRefusalReasonGet, signUpRefusalText, tokensRead } from './cognito-api.js';

// Signing in through another identity provider a Cognito user pool federates ("Continue with
// Google"): contract doc/auth-contract.md#signing-in-through-another-identity-provider. The person
// leaves the page for the provider and comes back to it with a code, which the page changes for
// tokens of the pool (OAuth 2.0 authorization code with PKCE: no secret is in the page).
//
//   federatedBegin        the page is left for the provider. what is needed at the return is kept by
//                         the tab (sessionStorage): the state, the proof key, where the person was
//   federatedReturnRead   whether the address the page opened with is the answer to that
//   federatedReturnTake   the code changed for tokens, or why the provider did not sign the person in
//
// A session of this kind belongs to an app client of its own (config.federated.clientId), which
// signs in through such providers only: the tokens say it, and every service knows from it that
// the session never passed the MFA of the pool.

const PENDING_KEY = 'react-doc.auth.cognito.federated';
// the parameters of the answer, the page's to take off its address
export const FEDERATED_PARAM_LIST = ['code', 'state', 'error', 'error_description'];
const SCOPE_DEFAULT_LIST = ['openid', 'email', 'profile', 'aws.cognito.signin.user.admin'];
// what Cognito answers the first time an identity was bound to an account while it signed in: the
// binding is made, and the same sign-in once more succeeds
const ERROR_BOUND_JUST_NOW = /already found an entry for username/i;

const base64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function randomText(byteCount = 32) {
  const bytes = new Uint8Array(byteCount);
  globalThis.crypto.getRandomValues(bytes);
  return base64Url(bytes);
}

// the challenge of a proof key: the SHA-256 of the verifier, base64url (RFC 7636)
export async function pkceChallengeBuild(verifier) {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  return base64Url(new Uint8Array(digest));
}

// the providers a person may sign in through, of the config of an auth provider ([] : none)
export function federatedProviderList(config) {
  const federated = config?.federated;
  if (!federated?.domain || !federated?.clientId) return [];
  return (Array.isArray(federated.providerList) ? federated.providerList : []).filter((one) => one?.id);
}

// where the provider sends the person back: this page, without its query (the exact address the
// app client of the pool lists)
export function redirectUriGet(urlText) {
  const url = new URL(urlText);
  return `${url.origin}${url.pathname}`;
}

// the address the page is left for: the authorize endpoint of the pool, naming the provider
export function authorizeUrlBuild(config, { providerId, state, challenge, redirectUri }) {
  const query = new URLSearchParams({
    identity_provider: providerId,
    response_type: 'code',
    client_id: config.federated.clientId,
    redirect_uri: redirectUri,
    scope: (config.federated.scopeList?.length ? config.federated.scopeList : SCOPE_DEFAULT_LIST).join(' '),
    state,
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  return `https://${config.federated.domain}/oauth2/authorize?${query}`;
}

function pendingRead() {
  try {
    return JSON.parse(globalThis.sessionStorage?.getItem(PENDING_KEY) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
}

function pendingWrite(pending) {
  try {
    if (pending) globalThis.sessionStorage?.setItem(PENDING_KEY, JSON.stringify(pending));
    else globalThis.sessionStorage?.removeItem(PENDING_KEY);
  } catch {
    // a browser refusing storage: the return cannot be taken, and says so
  }
}

// the page is left for the provider. keep: where the session will be kept ('local' | 'session').
// isRetried: the same sign-in once more, after the identity was bound to its account
export async function federatedBegin({ config, providerRef, providerId, keep = 'session', urlBack, isRetried = false }) {
  if (!globalThis.crypto?.subtle) return { code: -1, message: 'This page is not served over https, so it cannot sign in through another identity provider.' };
  const verifier = randomText(48);
  const state = randomText(24);
  const urlNow = urlBack ?? globalThis.location.href;
  const redirectUri = redirectUriGet(urlNow);
  pendingWrite({ state, verifier, providerRef, providerId, redirectUri, urlBack: urlNow, keep, isRetried });
  globalThis.location.assign(authorizeUrlBuild(config, { providerId, state, challenge: await pkceChallengeBuild(verifier), redirectUri }));
  return { code: 0, message: '' };
}

// what the address the page opened with carries of a sign-in the tab began: undefined when it is
// not the answer to one (no state, or not the state the tab kept)
export function federatedReturnRead(urlText) {
  let url;
  try {
    url = new URL(urlText);
  } catch {
    return undefined;
  }
  const state = url.searchParams.get('state');
  if (!state || !(url.searchParams.has('code') || url.searchParams.has('error'))) return undefined;
  const pending = pendingRead();
  if (!pending || pending.state !== state) return undefined;
  return {
    type: 'federated', paramList: FEDERATED_PARAM_LIST, pending,
    code: url.searchParams.get('code') ?? '', error: url.searchParams.get('error') ?? '', errorDescription: url.searchParams.get('error_description') ?? '',
  };
}

// the code changed for the tokens of the pool. Cognito answers this call to a page of any origin
// for an app client without a secret
async function tokenExchange(config, pending, code) {
  let response;
  try {
    response = await fetch(`https://${config.federated.domain}/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ grant_type: 'authorization_code', client_id: config.federated.clientId, code, redirect_uri: pending.redirectUri, code_verifier: pending.verifier }),
      cache: 'no-store',
    });
  } catch (error) {
    return { code: -9, message: `Cognito was not reached (${String(error?.message ?? error)})` };
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || !payload.access_token) return { code: -1, message: `Cognito did not answer the sign-in with tokens (${payload.error ?? response.status}).` };
  return {
    code: 0, message: '',
    data: {
      tokens: tokensRead(
        { AccessToken: payload.access_token, IdToken: payload.id_token ?? '', RefreshToken: payload.refresh_token ?? '', ExpiresIn: payload.expires_in },
        '', config.federated.clientId,
      ),
    },
  };
}

// what came back, taken for the provider it was begun for -> { code, message, data: { tokens?,
// keep?, notice?, url?, isLeaving? } }. isLeaving: the page is being left again (the one retry)
export async function federatedReturnTake({ config, providerRef, data }) {
  const pending = data.pending;
  if (pending.providerRef !== providerRef) return { code: -3, message: 'begun for another auth provider' };
  pendingWrite(undefined);
  const provider = federatedProviderList(config).find((one) => one.id === pending.providerId);
  const label = provider?.label ?? pending.providerId;
  if (data.error) {
    // the identity was bound to its account while it signed in: the same sign-in once more is the sign-in
    if (ERROR_BOUND_JUST_NOW.test(data.errorDescription) && !pending.isRetried) {
      await federatedBegin({ config, providerRef, providerId: pending.providerId, keep: pending.keep, urlBack: pending.urlBack, isRetried: true });
      return { code: 0, message: '', data: { isLeaving: true } };
    }
    const reason = signUpRefusalReasonGet(data.errorDescription);
    const text = reason || /failed with error/i.test(data.errorDescription)
      ? signUpRefusalText(data.errorDescription)
      : data.error === 'access_denied' ? `Signing in with ${label} was not completed.` : `${label} did not sign you in (${data.errorDescription || data.error}).`;
    return { code: -1, message: text, data: { notice: { text, isError: true }, url: pending.urlBack } };
  }
  const exchanged = await tokenExchange(config, pending, data.code);
  if (exchanged.code !== 0) return { code: exchanged.code, message: exchanged.message, data: { notice: { text: exchanged.message, isError: true }, url: pending.urlBack } };
  return { code: 0, message: '', data: { tokens: exchanged.data.tokens, keep: pending.keep, url: pending.urlBack } };
}

// whether a session was signed in by another identity provider: its tokens are of the app client
// that signs in through them
export function sessionIsFederated(config, tokens) {
  const clientId = tokens?.clientId || jwtClaimsRead(tokens?.accessToken).client_id || '';
  return Boolean(config?.federated?.clientId) && clientId === config.federated.clientId;
}
