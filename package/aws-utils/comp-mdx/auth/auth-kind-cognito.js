import { cognitoRefresh, cognitoSignOut, cognitoSignUpConfirm, identityOfTokensGet } from './cognito-api.js';
import { accountAuthOfStatusRead, accountPolicyTake, accountStatusGet } from './account-api.js';
import { federatedReturnRead, federatedReturnTake } from './cognito-federated.js';
import { accountLinkApiCreate, accountLinkUrlBuild, linkCredentialGet, linkReturnRead, linkReturnTake, linkSessionCheck } from './account-link.js';
import { AuthSignInModel } from './AuthSignInModel.js';
import { AuthSignIn } from './AuthSignIn.jsx';
import { AuthStepUpModel } from './AuthStepUpModel.js';
import { AuthStepUp } from './AuthStepUp.jsx';

// The auth kind cognito (contract: doc/auth-contract.md; what a kind is: react-doc
// main/doc_page_impl_auth.md#auth-kinds-of-a-package). The auth layer of the page calls it for a
// provider of the type aws-utils.auth-cognito: to read the config of the provider, to check and
// refresh what the browser kept of a session, to end one, and to draw the sign-in dialog.
//
// the data of a session of this kind is its tokens: { accessToken, idToken, refreshToken,
// timeExpire, clientId? } (clientId: the app client they are of, when it is the one of another
// identity provider). A consumer is given the access token only.
//
// a person comes back to the page for this kind in two ways (returnRead, returnTake):
//   the link of a confirmation email    ?auth=cognito.confirm&client=…&user=…&code=…
//   the answer of another identity      ?code=…&state=…   (or ?error=…&state=…), to a sign-in
//   provider                            this tab began (cognito-federated.js)
// and a page is opened the same way by a link of an account, by anyone holding it:
//   an account link                     ?auth=cognito.link&token=…   (account-link.js)
// the session it makes is of a link, not of a person: its data is { linkToken, link, account,
// roleList }, it holds no token of the account, and nothing of the account itself is reached with it.

// what the link of a confirmation email says it is (the account service writes it)
const LINK_ACTION_CONFIRM = 'cognito.confirm';
const LINK_PARAM_LIST = ['auth', 'client', 'user', 'code'];
const CODE_NOT_MINE = -3;

// the access token is refreshed when it has less than this left (ms)
const REFRESH_MARGIN = 2 * 60 * 1000;

const REGION_REGEX = /^[a-z]{2}(-[a-z]+)+-\d+$/;

export const authKindCognito = {
  // the mode of a provider where a person sees and changes their own account (AwsAuthSession): what the
  // session line of the page offers as Account…
  accountMode: 'session',
  // the config of a provider, from metadata.auth of its object: { region, userPoolId, clientId,
  // accountApiUrl?, federated?: { domain, clientId, scopeList?, providerList: [{ id, way, label }] } }
  configRead(metadataAuth) {
    const source = metadataAuth && typeof metadataAuth === 'object' ? metadataAuth : {};
    const federated = source.federated && typeof source.federated === 'object' ? source.federated : undefined;
    const config = {
      region: String(source.region ?? '').trim(),
      userPoolId: String(source.userPoolId ?? '').trim(),
      clientId: String(source.clientId ?? '').trim(),
      accountApiUrl: String(source.accountApiUrl ?? '').trim().replace(/\/+$/, ''),
      // the identity providers the pool federates: where the page sends a person to sign in
      // through one, and the app client such a session is of
      ...(federated?.domain && federated?.clientId ? {
        federated: {
          domain: String(federated.domain).trim().replace(/^https?:\/\//, '').replace(/\/+$/, ''),
          clientId: String(federated.clientId).trim(),
          scopeList: Array.isArray(federated.scopeList) ? federated.scopeList.map(String) : [],
          providerList: (Array.isArray(federated.providerList) ? federated.providerList : [])
            .filter((one) => one?.id).map((one) => ({ id: String(one.id), way: String(one.way ?? ''), label: String(one.label ?? one.id) })),
        },
      } : {}),
    };
    const missingList = ['region', 'userPoolId', 'clientId'].filter((key) => !config[key]);
    if (missingList.length > 0) {
      return { config, message: `the entry of the object names its user pool in metadata.auth: ${missingList.join(', ')} ${missingList.length > 1 ? 'are' : 'is'} missing` };
    }
    if (!REGION_REGEX.test(config.region)) return { config, message: `metadata.auth.region is an AWS region (us-east-1): ${config.region}` };
    if (!config.userPoolId.startsWith(`${config.region}_`)) return { config, message: `metadata.auth.userPoolId is a pool of the region ${config.region} (${config.region}_…): ${config.userPoolId}` };
    return { config, message: '' };
  },

  // what the browser kept is usable while it holds a refresh token: the access token is made anew
  // a session of a link is usable while its link has not ended by the clock
  sessionCheck({ data }) {
    if (data?.linkToken) return linkSessionCheck(data);
    if (!data?.refreshToken || !data?.accessToken) return { isUsable: false };
    return { isUsable: true, identity: identityOfTokensGet(data), timeExpire: Number(data.timeExpire) || 0 };
  },

  // the access token of the session, refreshed when it is about to end. isFresh: refreshed now,
  // whatever time it has left: a token says the groups its user had when it was made, so a
  // group given since is only in a new one
  // a session of a link: the token of the link, for the link door of a service; nothing refreshes it
  async credentialGet({ config, data, isFresh = false }) {
    if (data?.linkToken) return linkCredentialGet(data);
    if (!data?.accessToken) return { code: -7, message: 'not signed in' };
    if (!isFresh && Number(data.timeExpire) - Date.now() > REFRESH_MARGIN) {
      return { code: 0, message: '', data: { token: data.accessToken, tokenType: 'Bearer', timeExpire: data.timeExpire } };
    }
    const refreshed = await cognitoRefresh(config, data);
    if (refreshed.code !== 0) {
      // Cognito says the refresh token is not good any more: the session ended
      const errorType = refreshed.data?.errorType ?? '';
      if (errorType === 'NotAuthorizedException' || errorType === 'UserNotFoundException') {
        return { code: -7, message: 'the session ended (it was revoked, or it is too old): sign in again' };
      }
      // Cognito was not reached: a token that still has time left is used as it is
      if (Number(data.timeExpire) > Date.now()) return { code: 0, message: '', data: { token: data.accessToken, tokenType: 'Bearer', timeExpire: data.timeExpire } };
      return { code: refreshed.code, message: refreshed.message };
    }
    const tokens = refreshed.data.tokens;
    // session: what the auth layer keeps from now on (the new tokens); it is not handed to the consumer
    return {
      code: 0, message: '',
      data: {
        token: tokens.accessToken, tokenType: 'Bearer', timeExpire: tokens.timeExpire,
        session: { data: tokens, identity: identityOfTokensGet(tokens), timeExpire: tokens.timeExpire },
      },
    };
  },

  // a session of a link is only forgotten: there is nothing of it to end at Cognito
  async signOut({ config, data }) {
    if (data?.linkToken) return;
    if (data?.refreshToken) await cognitoSignOut(config, data);
  },

  signInModelCreate: ({ provider, authStore, intent, notice, policy, isSignUpOffered, wayList }) => new AuthSignInModel({ provider, authStore, intent, notice, policy, isSignUpOffered, wayList }),
  SignInComp: AuthSignIn,

  // what a backend asked of the session signed in beyond who it is (doc/auth-contract.md#what-an-app-asks):
  // the code of the authenticator for apps, a code sent to the address, the authenticator set up, or a
  // sign-in again by a way that is let in. opened by the auth layer in its step-up dialog
  stepUpModelCreate: ({ provider, authStore, refusal, reason }) => new AuthStepUpModel({ provider, authStore, refusal, reason }),
  StepUpComp: AuthStepUp,

  // a session is a session of a user pool and the app client a page signs in with, whichever
  // object of whichever doc page names them: a person who signed in at one page of an address
  // (the way in of a product) is signed in at the others (the pages of the product)
  sessionKeyGet: ({ config }) => (config?.userPoolId && config?.clientId ? `${config.userPoolId}:${config.clientId}` : ''),

  // the account signed in takes what a named sign-up policy of the account service gives
  // (doc/auth-contract.md#named-sign-up-policies): its roles, which the next access token carries
  async policyTake({ config, data, policy }) {
    if (data?.linkToken) return { code: -8, message: 'a link takes no policy' };
    if (!data?.accessToken) return { code: -7, message: 'not signed in' };
    return accountPolicyTake(config, data.accessToken, policy);
  },

  // what the address the page opened with carries for this kind
  returnRead({ url }) {
    let query;
    try {
      query = new URL(url).searchParams;
    } catch {
      return undefined;
    }
    if (query.get('auth') === LINK_ACTION_CONFIRM) {
      return { type: 'confirm', paramList: LINK_PARAM_LIST, clientId: query.get('client') ?? '', userName: query.get('user') ?? '', code: query.get('code') ?? '' };
    }
    return linkReturnRead(url) ?? federatedReturnRead(url);
  },

  // what came back, taken for one provider: -3 when it is not that provider's
  async returnTake({ provider, data, authStore }) {
    const config = provider.config;
    // a link of an account: its account service says what it opens
    if (data.type === 'link') return linkReturnTake({ provider, data, authStore });
    if (data.type === 'confirm') {
      // a registration is confirmed through the sign-up client of the pool (the status of the account
      // service names it); the link names the client a page signs in with, or that one
      const auth = config.accountApiUrl ? accountAuthOfStatusRead(config, await accountStatusGet(config)) : accountAuthOfStatusRead(config, undefined);
      if (data.clientId !== config.clientId && data.clientId !== auth.clientIdSignUp) return { code: CODE_NOT_MINE, message: 'the link is of another user pool' };
      const field = { userName: data.userName, email: data.userName };
      if (!data.userName || !data.code) return { code: -1, message: 'The link is not whole: open it from the email again.', data: { notice: { text: 'The link is not whole: open it from the email again.', isError: true } } };
      const result = await cognitoSignUpConfirm(config, data.userName, data.code, auth.clientIdSignUp);
      if (result.code !== 0) return { code: result.code, message: result.message, data: { notice: { text: result.message, isError: true, field } } };
      // an account registered without a password signs in by a code sent to its address
      const how = auth.wayList.includes('emailCode') ? ' (with your password, or by a code sent to your address)' : '';
      const text = result.data.isAlready ? `The address of this account is confirmed already: sign in${how}.` : `Your email address is confirmed: sign in${how}.`;
      return { code: 0, message: text, data: { notice: { text, field } } };
    }
    if (data.type === 'federated') {
      const result = await federatedReturnTake({ config, providerRef: provider.ref, data });
      if (result.code !== 0 || !result.data?.tokens) return result;
      const tokens = result.data.tokens;
      return {
        code: 0, message: '',
        data: { url: result.data.url, session: { data: tokens, identity: identityOfTokensGet(tokens), timeExpire: tokens.timeExpire, keep: result.data.keep === 'local' ? 'local' : 'session' } },
      };
    }
    return { code: CODE_NOT_MINE, message: 'not of this kind' };
  },

  // the links of an account (@react-doc/backend_remote/account-link/doc/README.md): what its owner
  // manages them with, for one app, and the address of one
  linkApiCreate: ({ config, credentialGet, app, levelRefusalTake }) => accountLinkApiCreate({ config, credentialGet, app, levelRefusalTake }),
  linkUrlBuild: ({ link, pageUrl, gate }) => accountLinkUrlBuild({ token: link?.key || link?.token || '', pageUrl, gate }),
};
