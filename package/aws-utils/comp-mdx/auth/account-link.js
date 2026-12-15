import { AUTH_LINK_REFUSAL_TEXT_BY_REASON } from '../../../../main/frontend/src/store/DocAuthStore.ts';
import { accountLinkOpen, accountMeLinkPost } from './account-api.js';

// Account links, on the page (contract: @react-doc/backend_remote/account-link/doc/README.md; the
// routes: doc/auth-contract.md#links-of-an-account): a public link of an account, which anyone
// holding it uses one app with as that account, without signing in. Two sides:
//
//   whoever opens one   the address carries ?auth=cognito.link&token=… . the kind takes the token off
//                       it (linkReturnRead), asks the account service what the link opens
//                       (linkReturnTake) and hands the auth layer a session of a link: the account it
//                       acts as, what the link gives, and a credential sent as "Link {token}" to the
//                       link door of a service (the paths below /l/)
//   its owner           a person signed in lists, issues, changes, revokes and forgets the links of
//                       their account for one app (accountLinkApiCreate: the link api of the package
//                       public-link), and builds the address of each (accountLinkUrlBuild)
//
// the data of a session of a link: { linkToken, link, account, roleList }, as POST /link/open
// answered. It holds no token of the account, and nothing here refreshes it: a link lasts until
// its end, or until its owner revokes it.

export const LINK_RETURN_ACTION = 'cognito.link';
const LINK_RETURN_PARAM_LIST = ['auth', 'token'];
const CODE_NOT_MINE = -3;
const CODE_AUTH_REQUIRED = -7;
const CODE_NOT_ALLOWED = -8;

// ---------- whoever opens a link ----------

// what the address carries for a link: { type: 'link', paramList, token } | undefined
export function linkReturnRead(url) {
  let query;
  try {
    query = new URL(url).searchParams;
  } catch {
    return undefined;
  }
  if (query.get('auth') !== LINK_RETURN_ACTION) return undefined;
  return { type: 'link', paramList: LINK_RETURN_PARAM_LIST, token: query.get('token') ?? '' };
}

// who a session of a link is: the account that issued it, with the link said beside it
export function identityOfLinkGet(data) {
  const link = data?.link ?? {};
  const account = data?.account ?? {};
  return {
    subject: `link:${String(link.linkId ?? '')}`,
    userId: String(account.userId ?? ''),
    userName: String(account.userName ?? ''),
    name: String(account.name ?? ''),
    email: '',
    roleList: Array.isArray(data?.roleList) ? data.roleList.map(String) : [],
    link: {
      linkId: String(link.linkId ?? ''),
      // what the link gives a request: edit where it says so, reading otherwise
      permission: link.permission === 'edit' ? 'edit' : 'read',
      app: String(link.app ?? ''),
      timeExpire: link.timeExpire ? String(link.timeExpire) : null,
    },
  };
}

// when the link of a session ends (ms; 0: no end)
const linkTimeExpireGet = (data) => Number(data?.link?.timeExpireMs) || 0;

const linkIsEnded = (data, timeNow = Date.now()) => {
  const timeExpire = linkTimeExpireGet(data);
  return timeExpire > 0 && timeExpire <= timeNow;
};

// what the browser kept of a session of a link is usable while the link has not ended by the clock
export function linkSessionCheck(data, timeNow = Date.now()) {
  if (!data?.linkToken || !data.link?.linkId || linkIsEnded(data, timeNow)) return { isUsable: false };
  return { isUsable: true, identity: identityOfLinkGet(data), timeExpire: linkTimeExpireGet(data) };
}

// the credential of a session of a link: its token, sent as "Link {token}" to the link door of a
// service ({url}/l{route}). never refreshed; past its end the session cannot be used any more
export function linkCredentialGet(data, timeNow = Date.now()) {
  if (!data?.linkToken) return { code: CODE_AUTH_REQUIRED, message: 'no link is open' };
  if (linkIsEnded(data, timeNow)) return { code: CODE_AUTH_REQUIRED, message: 'the link has ended' };
  return { code: 0, message: '', data: { token: data.linkToken, tokenType: 'Link', pathPrefix: '/l', timeExpire: linkTimeExpireGet(data) } };
}

// whether another provider of the kind, asked after this one, names another account service: a
// token this one does not know may be one of that one's
function providerNextIs(authStore, provider) {
  const providerList = (authStore?.providerList ?? []).filter((one) => one.kindId === provider.kindId && one.status === 'ready');
  const index = providerList.findIndex((one) => one.ref === provider.ref);
  return index >= 0 && providerList.slice(index + 1).some((one) => one.config?.accountApiUrl && one.config.accountApiUrl !== provider.config?.accountApiUrl);
}

// a link taken for one provider: the account service of the provider is asked what it opens.
//   -> a session of the account that is of a link, kept by the tab alone
//   -> a notice in plain words for a link that opens nothing
//   -> -3 (not this provider's) for a provider without an account service, and for a token its
//      account service does not know while another provider asked after it may: the first whose
//      account service knows the token takes it
export async function linkReturnTake({ provider, data, authStore }) {
  const config = provider.config ?? {};
  if (!config.accountApiUrl) return { code: CODE_NOT_MINE, message: 'the provider names no account service' };
  const refuse = (code, text) => ({ code, message: text, data: { notice: { text, isError: true } } });
  if (!data.token) return refuse(CODE_AUTH_REQUIRED, AUTH_LINK_REFUSAL_TEXT_BY_REASON.linkUnknown);
  const opened = await accountLinkOpen(config, data.token);
  if (opened.code !== 0) {
    const reason = String(opened.data?.reason ?? '');
    if (opened.code === CODE_AUTH_REQUIRED && reason === 'linkUnknown' && providerNextIs(authStore, provider)) {
      return { code: CODE_NOT_MINE, message: 'the link is not of this account service' };
    }
    return refuse(opened.code, AUTH_LINK_REFUSAL_TEXT_BY_REASON[reason] ?? (opened.message || 'The link could not be opened.'));
  }
  const sessionData = { linkToken: data.token, link: opened.data?.link ?? {}, account: opened.data?.account ?? {}, roleList: opened.data?.roleList ?? [] };
  if (!sessionData.link.linkId || !sessionData.account.userId) return refuse(-1, 'The account service did not say what this link opens.');
  if (linkIsEnded(sessionData)) return refuse(CODE_AUTH_REQUIRED, AUTH_LINK_REFUSAL_TEXT_BY_REASON.linkExpired);
  return {
    code: 0, message: '',
    data: { session: { data: sessionData, identity: identityOfLinkGet(sessionData), timeExpire: linkTimeExpireGet(sessionData), keep: 'session' } },
  };
}

// ---------- the owner of the links ----------

// the link api of the package public-link (@react-doc/package/public-link/doc/README.md#the-contract)
// over the links of the account signed in, for one app: what a page hands a PublicLinkStore as its
// api, with target { app }. Every failure comes back as { code, message, data }; the credential is
// asked at every request, and one that is of a link is refused here (a link issues no link).
//   config          the config of the auth provider (accountApiUrl)
//   credentialGet   () -> { code, message, data: { token, tokenType } } of the auth layer
//   app             the key the page names itself with at the services
// null where the provider names no account service
// levelRefusalTake(result) -> Promise<boolean>: a request refused for what the app of the links asks of
// the session (list, create and set ask it; revoke and remove ask nothing), handed to the auth layer;
// true once the session passed it, and the request is sent again once
export function accountLinkApiCreate({ config, credentialGet, app, levelRefusalTake }) {
  if (!config?.accountApiUrl) return null;
  const send = async (route, body) => {
    try {
      const credential = await credentialGet();
      if (credential.code !== 0) return { code: credential.code, message: credential.message, data: credential.data ?? null };
      if (String(credential.data?.tokenType ?? 'Bearer') !== 'Bearer') return { code: CODE_NOT_ALLOWED, message: 'a link issues no link', data: { reason: 'linkNotAllowed' } };
      return await accountMeLinkPost(config, credential.data, route, body);
    } catch (error) {
      return { code: -9, message: `the links were not asked (${String(error?.message ?? error)})`, data: null };
    }
  };
  const call = async (route, body, pick) => {
    let result = await send(route, body);
    const isRefusedWithReason = (result.code === CODE_AUTH_REQUIRED || result.code === CODE_NOT_ALLOWED) && result.data?.reason;
    if (isRefusedWithReason && typeof levelRefusalTake === 'function' && await levelRefusalTake(result)) result = await send(route, body);
    if (result.code !== 0) return result;
    return { code: 0, message: result.message, data: pick(result.data ?? {}) };
  };
  const linkOf = (data) => data.link;
  const appOf = (target) => String(target?.app ?? app ?? '');
  return {
    list: (target) => call('list', { app: appOf(target) }, (data) => ({ linkList: data.linkList ?? [], describe: data.describe ?? null })),
    create: ({ target, permissionList, expire, note } = {}) => call('create', { app: appOf(target), permissionList, expire, ...(note ? { note } : {}) }, linkOf),
    set: ({ linkId, permissionList, expire, note } = {}) => call('set', {
      linkId, ...(permissionList !== undefined ? { permissionList } : {}), ...(expire !== undefined ? { expire } : {}), ...(note !== undefined ? { note } : {}),
    }, linkOf),
    revoke: ({ linkId } = {}) => call('revoke', { linkId }, linkOf),
    remove: ({ linkId } = {}) => call('remove', { linkId }, (data) => ({ linkId: data.linkId ?? linkId })),
  };
}

// the address a holder of a link opens, built from where the owner's page is itself opened
// (@react-doc/backend_remote/account-link/doc/README.md#the-address-of-a-link):
//
//   a page served to anybody    {page}?auth=cognito.link&token={token}      the page's own path, no other query
//   a product (gate given)      {product}__gate/?key={target}&auth=cognito.link&token={token}
//
//   token     what the address carries: link.key where the link has one, else link.token
//   pageUrl   the address of the owner's page
//   gate      { key, base } of the target the page is served as, where people enter it by a way in
//             (base: the path of the target, "/abc123/"); null for a page served to anybody
export function accountLinkUrlBuild({ token, pageUrl, gate = null }) {
  let page;
  try {
    page = new URL(String(pageUrl ?? ''));
  } catch {
    return '';
  }
  if (!token) return '';
  const query = new URLSearchParams();
  let path = page.pathname;
  if (gate && typeof gate.base === 'string' && gate.base.startsWith('/')) {
    path = `${gate.base}${gate.base.endsWith('/') ? '' : '/'}__gate/`;
    if (gate.key) query.set('key', String(gate.key));
  }
  query.set('auth', LINK_RETURN_ACTION);
  query.set('token', String(token));
  return `${page.origin}${path}?${query.toString()}`;
}
