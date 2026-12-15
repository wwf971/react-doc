import { autorun, makeAutoObservable, observable, runInAction } from 'mobx';
import { authLevelRefusalKeyGet, authLevelRefusalRead } from '../lib/doc-auth-level.js';

// The auth service layer of the page (design: doc_page_impl_auth.md): it signs a person in
// against an identity provider, holds the sessions that succeeded, and hands a credential of a
// session to whoever has to prove who the person is: a storage point of a remote type, a
// component calling a backend. It knows no identity provider itself.
//
//   auth kind       the code of one sort of identity provider (Amazon Cognito, …): how its config
//                   reads, how a session is checked, refreshed and ended, and the component of its
//                   sign-in dialog. a package brings it (auth-kind.yaml), the plugin imports it
//   auth provider   one identity provider a person can sign in with: a frontend object whose type
//                   is the type of a kind, its config in metadata.auth of its entry
//   session         a succeeded authentication of one provider: who (identity), until when, and
//                   what the kind keeps to prove it (its tokens). kept by the browser as the
//                   person chose: this browser, this tab, or this page only
//   consumer        whoever asks a session for a credential, saying who it is: { kind, id, label }
//
// what a kind exports (its module is named by auth-kind.yaml of its package):
//
//   configRead(metadataAuth)                -> { config, message }   message '' when the config is usable
//   sessionCheck({ config, data })          -> { isUsable, identity?, timeExpire? }   of what the browser kept
//   credentialGet({ config, data, consumer }) -> Promise<{ code, message, data: { token, tokenType, timeExpire,
//                                              session?: { data, identity, timeExpire } } }>
//                                              a credential that is good now: refreshed when needed (data.session:
//                                              what the layer keeps from now on, never handed to the consumer);
//                                              code -7 when the session cannot be used
//   signOut({ config, data })               -> Promise<void>
//   signInModelCreate({ provider, authStore, intent, notice, policy, isSignUpOffered })
//                                           the state of one sign-in form (an observable model the
//                                             kind defines: its fields, its step, what is pending). it
//                                             calls authStore.signInDone(ref, { data, identity, timeExpire,
//                                             keep }) when the person is signed in. intent: what the form
//                                             opens for, 'signIn' or 'signUp' (registering, where the kind
//                                             offers it); notice: what a return left to say (below);
//                                             policy: the sign-up policy the place of the form registers a
//                                             person under, by its name ('': the general one of the backend);
//                                             isSignUpOffered false: nobody registers at this place
//   SignInComp                              a React component drawing that model, in the dialog of the page
//                                             or inline (AuthSignInPanel): ({ model, provider, authStore, reason })
//                                             (wayList of the input: the ways the place lets a person sign in
//                                             by, [] any: a refusal wayNotAllowed says them)
//
// optional, for a kind whose sessions may be asked more than who they are (a second factor, a way
// they began: doc_page_impl_auth.md#a-second-factor-asked-of-a-session):
//
//   stepUpModelCreate({ provider, authStore, refusal, reason })
//                                           the state of one step-up: what passes the refusal (a code of an
//                                             app, a code by email, an app set up, a sign-in again). it calls
//                                             authStore.stepUpDone(ref) once the session passed it, and
//                                             authStore.sessionReplace(ref, …) when passing it made new tokens.
//                                             refusal: authLevelRefusalRead of what a backend answered
//   StepUpComp                              the component drawing it, in the step-up dialog of the page:
//                                             ({ model, provider, authStore })
//
// optional, for a kind whose providers show a person their own account:
//
//   accountMode                             the name of the mode of a provider's object where a person
//                                             sees and changes their account (a password, an app of
//                                             codes): the session line offers it as Account…
//
// optional, for a kind whose sessions belong to an identity provider and not to one object:
//
//   sessionKeyGet({ config })               -> a text naming what a session of this provider is a
//                                             session OF (a user pool and its app client). two
//                                             providers answering the same text hold ONE session in
//                                             a browser: a person who signed in at one page of an
//                                             address is signed in at the others. '' or no such
//                                             function: a session of the provider object alone
//
// optional, for a kind whose backend gives an account something by a named sign-up policy:
//
//   policyTake({ config, data, policy })    -> Promise<{ code, message, data }>: the account signed in
//                                             asks for what the policy gives (roles). the layer makes
//                                             its credential anew after, so the roles are in it
//
// optional, for a kind whose accounts issue links (a public link of an account: anyone holding it
// uses one app as that account, doc_page_impl_auth.md#a-session-of-a-link):
//
//   linkApiCreate({ config, credentialGet, app, levelRefusalTake })
//                                           -> the link api of the accounts for one app (list, create, set,
//                                             revoke, remove, each answering { code, message, data }), asked
//                                             with the credential of the person signed in; null where the
//                                             provider names nothing that keeps links. levelRefusalTake: what
//                                             the app of the links asks of the session, handed to the layer
//   linkUrlBuild({ config, link, pageUrl, gate })
//                                           -> the address a holder of the link opens, from where the
//                                             owner's page is opened (pageUrl) and, where that page is
//                                             reached through a way in, its target (gate: { key, base })
//
//   a session such a kind hands the layer for a link says so in its identity (identity.link), and its
//   credential says how a request of it is sent: { token, tokenType, pathPrefix }
//
// optional, for a kind a person comes BACK to the page for (the link of a confirmation email, the
// answer of another identity provider the kind sent the person to):
//
//   returnRead({ url })                     -> { paramList, … } | undefined: what the address the page
//                                             opened with carries for this kind. paramList: the query
//                                             parameters that are its own, which the layer takes off the
//                                             address. read once, before any provider is known
//   returnTake({ provider, data, authStore }) -> Promise<{ code, message, data?: { session?, notice?, url? } }>
//                                             what came back, taken for one provider: code -3 when it is
//                                             not that provider's. session: { data, identity, timeExpire,
//                                             keep }, the person is signed in; notice: { text, isError?,
//                                             intent?, field? }, what the sign-in form says next; url: the
//                                             address the person left the page at, to go back to

export type AuthResult = { code: number; data?: any; message: string };

// the link a session is of, when it is the session of a link and not of a person signed in: which
// link, what it gives, the app it opens, and when it ends (a time text with its zone; null: no end)
export type AuthLink = { linkId: string; permission: 'read' | 'edit'; app: string; timeExpire: string | null };

// what the person may do with what stands behind a provider: everything an account may (a person
// signed in), what a link gives (edit, read), or nothing (signed out)
export type AuthAccess = 'full' | 'edit' | 'read' | 'none';

export type AuthIdentity = {
  // the id the identity provider gave (never the id our services key data by)
  subject: string;
  userName: string;
  name: string;
  email: string;
  // the roles the account holds, by name: what it may do beyond signing in. how a role is kept
  // is the kind's (a group of a Cognito user pool). AUTH_ROLE_ACCOUNT_ADMIN is the layer's own
  roleList: string[];
  // the id of the person in our own user table, once a backend said it ('' until then)
  userId: string;
  // present when the session is of a link: the account above is the one that issued it, and
  // whoever holds the link acts as it, in one app, as far as the link gives
  link?: AuthLink;
};

export type AuthSessionKeep = 'local' | 'session' | 'memory';

export type AuthSession = {
  providerRef: string;
  kindId: string;
  status: 'signedOut' | 'signedIn' | 'expired';
  message: string;
  identity?: AuthIdentity;
  timeSignedIn: number;
  // when the credential in hand ends (ms); the kind refreshes before that while it can
  timeExpire: number;
  keep: AuthSessionKeep;
  // the kind's own: its tokens. never shown, never given to a consumer whole
  data: any;
};

export type AuthProvider = {
  ref: string;
  id: string;
  name: string;
  description: string;
  typeId: string;
  docPageAlias: string;
  kindId: string;
  kindLabel: string;
  // the mode of the provider's object where a person sees and changes their own account (its
  // kind's accountMode): what the session line offers as Account…; '' none
  accountMode: string;
  status: 'ready' | 'loading' | 'missing' | 'kindMissing' | 'configInvalid';
  message: string;
  config: Record<string, any>;
};

export type AuthConsumer = { kind: string; id: string; label: string };

export type AuthKind = {
  id: string;
  label: string;
  description: string;
  typeId: string;
  kind: {
    configRead: (metadataAuth: any) => { config: Record<string, any>; message: string };
    sessionCheck: (input: { config: Record<string, any>; data: any }) => { isUsable: boolean; identity?: Partial<AuthIdentity>; timeExpire?: number };
    credentialGet: (input: { config: Record<string, any>; data: any; consumer: AuthConsumer; isFresh?: boolean }) => Promise<AuthResult>;
    signOut: (input: { config: Record<string, any>; data: any }) => Promise<void>;
    signInModelCreate?: (input: { provider: AuthProvider; authStore: DocAuthStore; intent?: AuthIntent; notice?: AuthNotice; policy?: string; isSignUpOffered?: boolean; wayList?: string[] }) => any;
    SignInComp: any;
    stepUpModelCreate?: (input: { provider: AuthProvider; authStore: DocAuthStore; refusal: AuthLevelRefusal; reason: string }) => any;
    StepUpComp?: any;
    sessionKeyGet?: (input: { config: Record<string, any> }) => string;
    policyTake?: (input: { config: Record<string, any>; data: any; policy: string }) => Promise<AuthResult>;
    returnRead?: (input: { url: string }) => (Record<string, any> & { paramList?: string[] }) | undefined;
    returnTake?: (input: { provider: AuthProvider; data: Record<string, any>; authStore: DocAuthStore }) => Promise<AuthResult>;
    accountMode?: string;
    linkApiCreate?: (input: { config: Record<string, any>; credentialGet: () => Promise<AuthResult>; app: string; levelRefusalTake?: (result: AuthResult) => Promise<boolean> }) => any | null;
    linkUrlBuild?: (input: { config: Record<string, any>; link: { key?: string; token?: string }; pageUrl: string; gate: { key?: string; base?: string } | null }) => string;
  };
};

// what a sign-in form opens for: signing in, or registering (where the kind of the provider offers it)
export type AuthIntent = 'signIn' | 'signUp';

// what the place a sign-in form stands at says of it: what it opens for, the sign-up policy a
// person registers under there (a name the backend of the kind knows; '': its general one), and
// whether anybody registers there at all; and the ways a person may sign in by there (a refusal
// wayNotAllowed of an app says them; [] or absent: any the provider offers)
export type AuthSignInOption = { intent?: AuthIntent; policy?: string; isSignUpOffered?: boolean; wayList?: string[] };

// a refusal of the level of a session (doc_page_impl_auth.md#a-second-factor-asked-of-a-session), as
// authLevelRefusalRead (lib/doc-auth-level.js) reads it
export type AuthLevelRefusal = {
  reason: string; code: number; message: string; factorList: string[]; way: string; wayList: string[];
  isAuthenticatorSet: boolean; isAuthenticatorAtSignIn: boolean; app: string;
};

// what a return to the page left for the sign-in form of a provider to say: "your address is
// confirmed: sign in", or why another identity provider did not sign the person in
export type AuthNotice = { text: string; isError?: boolean; intent?: AuthIntent; field?: Record<string, string> };

// a return being taken: the page opened with an address that carries something for an auth kind
export type AuthReturn = { status: 'idle' | 'waiting' | 'working' | 'done' | 'failed'; kindId: string; providerRef: string; message: string };

type Stores = { objectFrontendStore: any; objectStore: any };

// not signed in (or the session ended): the code a remote backend answers too
export const AUTH_CODE_SIGN_IN_REQUIRED = -7;

const SESSION_KEY_PREFIX = 'react-doc.auth.session:';
// a session of a link is kept by the tab under a name of its own, beside what the browser keeps of
// a person signed in: neither is read or written for the other
const SESSION_KEY_LINK_SUFFIX = ':link';

// what the page says of a link a backend refuses from now on (revoked, past its end, removed)
export const AUTH_LINK_ENDED_TEXT = 'The link works no more';
// the reasons a backend says with -7 for a link that works no more
const AUTH_LINK_END_REASON_LIST = ['linkUnknown', 'linkRevoked', 'linkExpired'];
// why a link is refused, as whoever keeps the accounts and every service says it (data.reason), in
// the words a person reads. the first three end the link (-7); the others refuse one request of
// it (-8), and the link goes on
export const AUTH_LINK_REFUSAL_TEXT_BY_REASON: Record<string, string> = {
  linkUnknown: 'This link is none: it was removed, or its address is mistyped.',
  linkRevoked: 'This link was revoked by whoever issued it.',
  linkExpired: 'This link has ended.',
  accountDisabled: 'The account of this link is disabled.',
  linkReadOnly: 'This link only reads.',
  linkNotAllowed: 'This link does not open that: it opens one app of its account, and nothing else of it.',
  groupRequired: 'The account of this link may not use this service.',
  linkMfaRequired: 'This link was issued by a session that did not give what is asked now (a second code, or a way to sign in): whoever shared it issues it again.',
  linkDoorOff: 'This service takes no links.',
};

// the words of the reason a link was refused with; '' for a refusal that says no reason of a link
// (what the backend said stands then)
export function authLinkRefusalWordGet(result: { data?: any } | undefined): string {
  return AUTH_LINK_REFUSAL_TEXT_BY_REASON[String(result?.data?.reason ?? '')] ?? '';
}

// what a refusal of a link says to a person: the words of its reason, else what the backend said
export function authLinkRefusalTextGet(result: { message?: string; data?: any } | undefined): string {
  return authLinkRefusalWordGet(result) || String(result?.message ?? '') || AUTH_LINK_ENDED_TEXT;
}

// an answer a backend refused a request of a link with, as the page says it: its message in the
// words of its reason. what a link does not open is said with what the backend named (which thing,
// which space), so nothing of the refusal is hidden. an answer that is no such refusal is left as it is
export function authLinkRefusalRead<Result extends { code?: number; message?: string; data?: any }>(result: Result): Result {
  if (result?.code !== AUTH_CODE_SIGN_IN_REQUIRED && result?.code !== -8) return result;
  const word = authLinkRefusalWordGet(result);
  if (!word) return result;
  const said = String(result.message ?? '').trim();
  const isDetailKept = result.data?.reason === 'linkNotAllowed' && said !== '' && said !== word;
  return { ...result, message: isDetailKept ? `${word} (${said})` : word };
}

// what a service answered a request of a link that is still good, as the page says it. a refusal
// with a reason of a link: in its words (above). a -7 that says no reason comes from a service
// that opens no link door (what stands before it knows no such path): the refusal of that one
// service, "This service takes no links" (-8 linkDoorOff), and never the end of the link
export function authLinkDoorAnswerRead<Result extends { code?: number; message?: string; data?: any }>(result: Result): Result {
  if (result?.code === AUTH_CODE_SIGN_IN_REQUIRED && !result.data?.reason) {
    return { ...result, code: -8, message: AUTH_LINK_REFUSAL_TEXT_BY_REASON.linkDoorOff, data: { ...(result.data ?? {}), reason: 'linkDoorOff' } };
  }
  return authLinkRefusalRead(result);
}

const identityEmpty = (): AuthIdentity => ({ subject: '', userName: '', name: '', email: '', roleList: [], userId: '' });

// the one role the layer itself knows: an account holding it manages the accounts of its
// provider (issues, changes, revokes them). an account like any other, marked with this role;
// a provider may have several. what it may really do is decided by the provider's backend
export const AUTH_ROLE_ACCOUNT_ADMIN = 'account-admin';

// a credential is made anew on request at most this often (ms): many requests refused at once
// for the same missing role ask for one new credential, not one each
const CREDENTIAL_FRESH_INTERVAL = 5000;
// the layer asking for itself (sessionRefresh): not listed among the consumers of a session
const CONSUMER_LAYER: AuthConsumer = { kind: 'layer', id: 'auth', label: 'Auth layer' };
// the link api of a provider asking for the person who manages the links of their account
const CONSUMER_LINK_API: AuthConsumer = { kind: 'layer', id: 'auth.link', label: 'Links of the account' };
// a kind answering that what came back is not for the provider it was asked about
const AUTH_CODE_RETURN_NOT_MINE = -3;
// a notice a return left, kept over the reload that brings the person back to where they were
const NOTICE_KEY_PREFIX = 'react-doc.auth.notice:';

export class DocAuthStore {
  stores: Stores;
  kindById = new Map<string, AuthKind>();
  // the session of every provider asked for so far, signed out ones included
  sessionByRef = observable.map<string, AuthSession>({}, { deep: false });
  // who asked a session for a credential, by provider: what the page shows as "used by"
  consumerListByRef = observable.map<string, (AuthConsumer & { timeLast: number })[]>({}, { deep: false });
  // the sign-in dialog: one at a time. model: the state of the dialog, the kind's own
  dialog: { providerRef: string; reason: string; model: any } | undefined = undefined;
  dialogResolveList: ((isSignedIn: boolean) => void)[] = [];
  // a credential being fetched, by provider: several consumers asking at once share one refresh
  credentialPromiseByRef = new Map<string, Promise<AuthResult>>();
  // when a credential was last made anew on request, by provider (ms)
  credentialTimeFreshByRef = new Map<string, number>();
  // called after a session ended (signed out, or signed in as someone else): a consumer drops
  // what it kept for the person before
  sessionEndListenerList: ((providerRef: string) => void)[] = [];
  // what the address the page opened with carries for an auth kind (returnRead), until a provider
  // of that kind is there to take it; and how taking it goes
  returnPending: { kindId: string; data: Record<string, any> } | undefined = undefined;
  returnState: AuthReturn = { status: 'idle', kindId: '', providerRef: '', message: '' };
  // what a return left for the sign-in form of a provider to say, until a form took it
  noticeByRef = observable.map<string, AuthNotice>({}, { deep: false });
  // how many sign-in forms stand inline in the page, by provider (AuthSignInPanel): where there is
  // one, it says what a return left, and no dialog opens over it
  panelCountByRef = new Map<string, number>();
  // a person signed in for this page alone (keep 'memory') while the tab uses a link: who the tab
  // is again once the link is left
  sessionAsideByRef = new Map<string, AuthSession>();
  // the link api handed out, by provider, app and person: the same one while the same person asks
  linkApiByKey = new Map<string, any>();
  // the step-up dialog: one at a time. refusal: what a backend asked of the session; reason: one line
  // of whoever opened it; model: the state of the kind's step-up
  stepUp: { providerRef: string; refusal: AuthLevelRefusal; reason: string; model: any } | undefined = undefined;
  stepUpResolveList: ((isPassed: boolean) => void)[] = [];
  // the refusals a person turned away, by provider: not asked again for the same session unless the
  // person asks (isAsked), so a page reading in the background throws no dialog twice
  stepUpDeclinedByRef = new Map<string, { sessionMark: string; keySet: Set<string> }>();

  constructor(stores: Stores, options: { kindList?: AuthKind[]; url?: string } = {}) {
    this.stores = stores;
    for (const kind of options.kindList ?? []) if (kind?.id && kind.kind && !this.kindById.has(kind.id)) this.kindById.set(kind.id, kind);
    makeAutoObservable(this, {
      stores: false,
      kindById: false,
      dialogResolveList: false,
      dialog: observable.ref,
      credentialPromiseByRef: false,
      credentialTimeFreshByRef: false,
      sessionEndListenerList: false,
      returnPending: observable.ref,
      returnState: observable.ref,
      panelCountByRef: false,
      sessionAsideByRef: false,
      linkApiByKey: false,
      stepUp: observable.ref,
      stepUpResolveList: false,
      stepUpDeclinedByRef: false,
    });
    this.returnBegin(options.url);
  }

  get kindList(): AuthKind[] {
    return [...this.kindById.values()];
  }

  // ---------- the providers ----------

  // the kind whose type an object of this type is
  private kindOfTypeGet(typeId: string): AuthKind | undefined {
    const registry = this.stores.objectStore?.typeRegistry;
    return this.kindList.find((kind) => kind.typeId === typeId || (registry?.typeGet?.(typeId) && registry.isAssignable(typeId, kind.typeId)));
  }

  // every auth provider of the page: the frontend objects whose type is the type of a kind
  get providerList(): AuthProvider[] {
    const { objectFrontendStore } = this.stores;
    const list: AuthProvider[] = [];
    for (const decl of objectFrontendStore?.declList ?? []) {
      const provider = this.providerGet(`frontend:${decl.id}`);
      if (provider.status !== 'missing' && provider.status !== 'loading') list.push(provider);
    }
    return list;
  }

  // the provider a reference names. an object still being read is 'loading'; one that is no
  // provider (no such object, or of another type) is 'missing'
  providerGet(refInput: string): AuthProvider {
    const ref = String(refInput ?? '');
    const base: AuthProvider = { ref, id: ref.replace(/^frontend:/, ''), name: '', description: '', typeId: '', docPageAlias: '', kindId: '', kindLabel: '', accountMode: '', status: 'missing', message: '', config: {} };
    const { objectFrontendStore } = this.stores;
    if (!ref || !objectFrontendStore) return { ...base, message: ref ? 'the page has no frontend objects' : 'no auth provider is named' };
    const state = objectFrontendStore.objectGet(ref);
    if (state.status === 'loading') return { ...base, status: 'loading' };
    if (state.status !== 'found') return { ...base, message: state.message || `${ref} is no frontend object of this page` };
    const kind = this.kindOfTypeGet(state.typeId);
    const filled = { ...base, id: state.id, ref: state.ref, name: state.name, description: state.description, typeId: state.typeId, docPageAlias: state.docPageAlias };
    if (!kind) {
      const isAuthType = /(^|\.)auth(-|$)/.test(state.typeId);
      return { ...filled, status: isAuthType ? 'kindMissing' : 'missing', message: `the type ${state.typeId} of ${state.name || ref} is the type of no auth kind of this page (the package bringing the kind is not imported)` };
    }
    const { config, message } = kind.kind.configRead(state.metadata?.auth);
    return { ...filled, kindId: kind.id, kindLabel: kind.label, accountMode: String(kind.kind.accountMode ?? ''), config, status: message ? 'configInvalid' : 'ready', message };
  }

  // ---------- the sessions ----------

  // the session of a provider: what the browser kept is read the first time it is asked
  sessionGet(ref: string): AuthSession {
    const session = this.sessionByRef.get(ref);
    if (session) return session;
    const provider = this.providerGet(ref);
    const empty = this.sessionEmptyBuild(ref, provider.kindId);
    // read later, not while rendering; a provider still loading is asked again when it is there
    if (provider.status === 'ready') queueMicrotask(() => this.sessionRestore(ref));
    return empty;
  }

  private sessionEmptyBuild(ref: string, kindId: string): AuthSession {
    return { providerRef: ref, kindId, status: 'signedOut', message: '', timeSignedIn: 0, timeExpire: 0, keep: 'memory', data: undefined };
  }

  private sessionRestore(ref: string) {
    if (this.sessionByRef.has(ref)) return;
    const provider = this.providerGet(ref);
    if (provider.status !== 'ready') return;
    const kind = this.kindById.get(provider.kindId)!;
    let session = this.sessionEmptyBuild(ref, provider.kindId);
    // kept under what the session is a session of, when the kind says it; before that a session
    // was kept under its provider object, which is still read
    const keyList = [...new Set([this.sessionKeptKeyGet(provider), ref])];
    // a session of a link the tab holds is read first: the tab uses it while it lasts, whoever is
    // signed in in the browser. it is read from the tab alone, under its own name
    const keyLink = `${keyList[0]}${SESSION_KEY_LINK_SUFFIX}`;
    const placeList = [['session', keyLink] as const, ...(['session', 'local'] as const).flatMap((one) => keyList.map((key) => [one, key] as const))];
    for (const [keep, key] of placeList) {
      const kept = keptRead(keep, key);
      if (!kept || kept.kindId !== provider.kindId) continue;
      const check = kind.kind.sessionCheck({ config: provider.config, data: kept.data });
      const identity = { ...identityEmpty(), ...(kept.identity ?? {}), ...(check.identity ?? {}) };
      // under the name of a link only a session of a link is read, and under the others never one
      if (!check.isUsable || Boolean(identity.link) !== (key === keyLink)) {
        keptRemove(keep, key);
        continue;
      }
      session = {
        ...session, status: 'signedIn', keep, data: kept.data, timeSignedIn: Number(kept.timeSignedIn) || 0,
        timeExpire: check.timeExpire ?? Number(kept.timeExpire) ?? 0,
        identity,
      };
      break;
    }
    runInAction(() => {
      if (!this.sessionByRef.has(ref)) this.sessionByRef.set(ref, session);
    });
  }

  // the name the browser keeps the session of a provider by: what the kind says the session is a
  // session of (an identity provider: two provider objects of one user pool, in two pages of one
  // address, hold one session), else the provider object itself
  private sessionKeptKeyGet(provider: AuthProvider): string {
    const key = provider.status === 'ready' ? this.kindById.get(provider.kindId)?.kind.sessionKeyGet?.({ config: provider.config }) : '';
    return key ? `${provider.kindId}:${key}` : provider.ref;
  }

  private sessionSet(session: AuthSession) {
    this.sessionByRef.set(session.providerRef, session);
    const key = this.sessionKeptKeyGet(this.providerGet(session.providerRef));
    // a session of a link is the tab's alone: written where no other tab reads it, under its own
    // name, and what the browser keeps of a person signed in is left as it is
    if (session.identity?.link) {
      keptRemove('session', `${key}${SESSION_KEY_LINK_SUFFIX}`);
      if (session.status === 'signedIn') {
        keptWrite('session', `${key}${SESSION_KEY_LINK_SUFFIX}`, {
          kindId: session.kindId, data: session.data, identity: session.identity, timeSignedIn: session.timeSignedIn, timeExpire: session.timeExpire,
        });
      }
      return;
    }
    for (const keep of ['session', 'local'] as const) for (const one of new Set([key, session.providerRef])) keptRemove(keep, one);
    if (session.status === 'signedIn' && session.keep !== 'memory') {
      keptWrite(session.keep, key, {
        kindId: session.kindId, data: session.data, identity: session.identity, timeSignedIn: session.timeSignedIn, timeExpire: session.timeExpire,
      });
    }
  }

  isSignedIn(ref: string): boolean {
    return this.sessionGet(ref).status === 'signedIn';
  }

  // whether the session of a provider is not known yet: the provider is being read, what the
  // browser kept of its session has not been read, or a person coming back to the page is being
  // signed in by its kind. A consumer says "one moment" then, never "sign in"
  sessionIsPending(ref: string): boolean {
    const provider = this.providerGet(ref);
    if (provider.status === 'loading') return true;
    if (provider.status !== 'ready') return false;
    if (!this.sessionByRef.has(ref)) return true;
    const isReturning = this.returnState.status === 'waiting' || this.returnState.status === 'working';
    return isReturning && this.returnState.kindId === provider.kindId && this.sessionByRef.get(ref)?.status !== 'signedIn';
  }

  // whether the account signed in to a provider holds a role: for what a page shows (an account
  // console, a button). never a permission: the backend asked decides again
  sessionRoleHas(ref: string, role: string): boolean {
    const session = this.sessionGet(ref);
    return session.status === 'signedIn' && (session.identity?.roleList ?? []).includes(role);
  }

  // what the person may do with what stands behind a provider (doc_page_impl_auth.md#a-session-of-a-link):
  // 'full' a person signed in, 'edit' or 'read' whoever holds a link (what the link gives), 'none'
  // nobody. for what a page shows (no way to change anything where it only reads), never a
  // permission: the backend asked decides again
  sessionAccessGet(ref: string): AuthAccess {
    const session = this.sessionGet(ref);
    if (session.status !== 'signedIn') return 'none';
    const link = session.identity?.link;
    if (!link) return 'full';
    return link.permission === 'edit' ? 'edit' : 'read';
  }

  // the link the session of a provider is of; null for a person signed in, and for nobody
  sessionLinkGet(ref: string): AuthLink | null {
    const session = this.sessionGet(ref);
    return session.status === 'signedIn' ? session.identity?.link ?? null : null;
  }

  // a sign-in the kind's dialog reports: the session of the provider from now on
  signInDone(ref: string, input: { data: any; identity?: Partial<AuthIdentity>; timeExpire?: number; keep?: AuthSessionKeep }) {
    const provider = this.providerGet(ref);
    const before = this.sessionByRef.get(ref);
    const subjectBefore = before?.identity?.subject ?? '';
    const identity = { ...identityEmpty(), ...(input.identity ?? {}) };
    const isLink = Boolean(identity.link);
    if (isLink) {
      // a link takes the tab and nothing else: a person signed in for this page alone is kept
      // aside (one the browser keeps stays kept), and is who the tab is again once the link is left
      if (before?.status === 'signedIn' && !before.identity?.link && before.keep === 'memory') this.sessionAsideByRef.set(ref, before);
    } else {
      // a person signing in where a link was used: the link is left
      this.sessionAsideByRef.delete(ref);
      if (before?.identity?.link) keptRemove('session', `${this.sessionKeptKeyGet(provider)}${SESSION_KEY_LINK_SUFFIX}`);
    }
    // a credential on its way is of whoever was there before
    if (subjectBefore !== identity.subject) this.credentialPromiseByRef.delete(ref);
    this.sessionSet({
      providerRef: ref, kindId: provider.kindId, status: 'signedIn', message: '', identity,
      // a session of a link is never kept beyond the tab, whatever its kind says
      timeSignedIn: Date.now(), timeExpire: input.timeExpire ?? 0, keep: isLink ? 'session' : input.keep ?? 'session', data: input.data,
    });
    // another person than before: what consumers kept of the one before goes, and what was asked of
    // the session before is asked of nobody
    if (subjectBefore && subjectBefore !== identity.subject) {
      if (this.stepUp?.providerRef === ref) this.stepUpResolve(false);
      this.sessionEndNotify(ref);
    }
    if (this.dialog?.providerRef === ref) this.dialogResolve(true);
  }

  // the session of the person signed in, made anew by its kind without a sign-in: passing a second
  // factor began a session of its own, with new tokens (doc_page_impl_auth.md#a-second-factor-asked-of-a-session).
  // the same person only (else false, nothing changed); kept where the session before was kept, and
  // what a backend told of the person (the user id) stays. consumers are told nothing: nobody left
  sessionReplace(ref: string, input: { data: any; identity?: Partial<AuthIdentity>; timeExpire?: number }): boolean {
    const session = this.sessionByRef.get(ref);
    if (!session || session.status !== 'signedIn' || session.identity?.link) return false;
    const identity = { ...identityEmpty(), ...(session.identity ?? {}), ...(input.identity ?? {}) };
    if (identity.subject !== (session.identity?.subject ?? '')) return false;
    // a credential on its way is of the session before
    this.credentialPromiseByRef.delete(ref);
    this.sessionSet({ ...session, data: input.data, identity, timeExpire: input.timeExpire ?? session.timeExpire, timeSignedIn: Date.now() });
    return true;
  }

  // what a backend told about the person (the user id of our own user table, a name)
  identitySet(ref: string, patch: Partial<AuthIdentity>) {
    const session = this.sessionByRef.get(ref);
    if (!session || session.status !== 'signedIn') return;
    const identity = { ...identityEmpty(), ...(session.identity ?? {}), ...patch };
    if (JSON.stringify(identity) === JSON.stringify(session.identity)) return;
    this.sessionSet({ ...session, identity });
  }

  async signOut(ref: string): Promise<void> {
    // what the tab holds is read first, so that what is ended is known: a link, or a person
    if (!this.sessionByRef.has(ref)) this.sessionRestore(ref);
    const session = this.sessionByRef.get(ref);
    const provider = this.providerGet(ref);
    // a link is left, not signed out: nothing of the person signed in in this browser is touched
    if (session?.identity?.link) {
      this.linkLeave(ref);
      return;
    }
    runInAction(() => {
      this.sessionSet(this.sessionEmptyBuild(ref, provider.kindId));
      this.consumerListByRef.delete(ref);
    });
    // what was asked of the session that ended is asked of nobody now
    if (this.stepUp?.providerRef === ref) this.stepUpResolve(false);
    this.sessionEndNotify(ref);
    const kind = this.kindById.get(provider.kindId);
    if (session?.data && kind) {
      // the tokens are revoked at the provider too; the page is signed out whatever it answers
      try {
        await kind.kind.signOut({ config: provider.config, data: session.data });
      } catch {
        // the session is gone from this browser already
      }
    }
  }

  // a session of a link left (Leave of the account control), or dropped once it ended: the tab
  // forgets it and is whoever was signed in before, the person kept aside or the one the browser
  // keeps. nothing is asked of the identity provider, and nothing else the browser keeps is changed
  private linkLeave(ref: string) {
    const provider = this.providerGet(ref);
    runInAction(() => {
      keptRemove('session', `${this.sessionKeptKeyGet(provider)}${SESSION_KEY_LINK_SUFFIX}`);
      this.consumerListByRef.delete(ref);
      this.credentialPromiseByRef.delete(ref);
      const aside = this.sessionAsideByRef.get(ref);
      this.sessionAsideByRef.delete(ref);
      this.sessionByRef.delete(ref);
      if (aside) this.sessionByRef.set(ref, aside);
      else this.sessionRestore(ref);
      if (!this.sessionByRef.has(ref)) this.sessionByRef.set(ref, this.sessionEmptyBuild(ref, provider.kindId));
    });
    this.sessionEndNotify(ref);
  }

  // a session of a link ended: the page says that the link works no more, and what consumers kept
  // of the account goes. the tab keeps nothing of it
  private linkEnd(ref: string, session: AuthSession) {
    runInAction(() => {
      this.sessionSet({ ...session, status: 'expired', message: AUTH_LINK_ENDED_TEXT, data: undefined });
    });
    this.sessionEndNotify(ref);
  }

  // what a backend answered a request sent with the credential of a link: a link that is none,
  // revoked or past its end (-7 with that reason) ends the session of it. whoever sends such a
  // request hands the answer here. true when the session ended by it
  linkRefusalTake(ref: string, result: { code?: number; data?: any } | undefined): boolean {
    const session = this.sessionByRef.get(ref);
    if (!session || session.status !== 'signedIn' || !session.identity?.link) return false;
    if (result?.code !== AUTH_CODE_SIGN_IN_REQUIRED || !AUTH_LINK_END_REASON_LIST.includes(String(result.data?.reason ?? ''))) return false;
    this.linkEnd(ref, session);
    return true;
  }

  // ---------- the links of an account ----------

  // the link api of the accounts of a provider for one app (the five functions of a public link:
  // list, create, set, revoke, remove), asked as the person signed in: what the owner's page
  // manages the links of their account with. null where there is none to hand: the kind brings
  // no links, the provider names nothing that keeps them, or the session is not a person's own
  // (nobody signed in; a link issues no link)
  linkApiGet(ref: string, app: string): any | null {
    const provider = this.providerGet(ref);
    if (provider.status !== 'ready' || this.sessionAccessGet(ref) !== 'full') return null;
    const linkApiCreate = this.kindById.get(provider.kindId)?.kind.linkApiCreate;
    if (!linkApiCreate) return null;
    const key = `${ref}\n${app}\n${this.sessionByRef.get(ref)?.identity?.subject ?? ''}`;
    if (!this.linkApiByKey.has(key)) {
      this.linkApiByKey.set(key, linkApiCreate({
        config: provider.config, app,
        // asked at every request: a tab that is a link by then is refused here, before the kind
        credentialGet: () => (this.sessionByRef.get(ref)?.identity?.link
          ? Promise.resolve({ code: -8, message: 'a link issues no link' })
          : this.credentialGet(ref, { consumer: CONSUMER_LINK_API })),
        // what the app of the links asks of the session (a second code): asked of the person, then sent again
        levelRefusalTake: (result: AuthResult) => this.levelRefusalTake(ref, result),
      }) ?? null);
    }
    return this.linkApiByKey.get(key);
  }

  // the address a holder of a link of an account opens, built by the kind from where the owner's
  // page is opened (pageUrl: by default this page) and, where that page is reached through a way
  // in, its target (gate: { key, base }). '' where the kind builds none
  linkUrlBuild(ref: string, link: { key?: string; token?: string } | undefined, option: { pageUrl?: string; gate?: { key?: string; base?: string } | null } = {}): string {
    const provider = this.providerGet(ref);
    const linkUrlBuild = this.kindById.get(provider.kindId)?.kind.linkUrlBuild;
    if (provider.status !== 'ready' || !linkUrlBuild || !link) return '';
    const pageUrl = option.pageUrl ?? (typeof globalThis.location?.href === 'string' ? globalThis.location.href : '');
    try {
      return String(linkUrlBuild({ config: provider.config, link, pageUrl, gate: option.gate ?? null }) ?? '');
    } catch {
      return '';
    }
  }

  sessionEndListen(listener: (providerRef: string) => void): () => void {
    this.sessionEndListenerList.push(listener);
    return () => {
      this.sessionEndListenerList = this.sessionEndListenerList.filter((one) => one !== listener);
    };
  }

  private sessionEndNotify(ref: string) {
    for (const listener of [...this.sessionEndListenerList]) {
      try {
        listener(ref);
      } catch (error) {
        console.error('[doc-auth] a session end listener failed', error);
      }
    }
  }

  // ---------- coming back to the page ----------

  // what the address the page opened with carries for an auth kind (the link of a confirmation
  // email, the answer of another identity provider): read once, its parameters taken off the
  // address, then taken by the first provider of that kind it is for, once that provider is there
  private returnBegin(urlInput?: string) {
    const url = urlInput ?? (typeof globalThis.location?.href === 'string' ? globalThis.location.href : '');
    if (!url) return;
    for (const kind of this.kindList) {
      let data: (Record<string, any> & { paramList?: string[] }) | undefined;
      try {
        data = kind.kind.returnRead?.({ url });
      } catch (error) {
        console.error(`[doc-auth] the kind ${kind.id} could not read the address`, error);
      }
      if (!data) continue;
      this.returnPending = { kindId: kind.id, data };
      this.returnState = { status: 'waiting', kindId: kind.id, providerRef: '', message: '' };
      addressParamRemove(data.paramList ?? []);
      break;
    }
    // a notice kept over a reload (a return that sent the person back to where they were)
    for (const [ref, notice] of noticeKeptTake()) this.noticeByRef.set(ref, notice);
    if (!this.returnPending) return;
    const dispose = autorun(() => {
      const pending = this.returnPending;
      if (!pending) return;
      const providerList = this.providerList.filter((provider) => provider.kindId === pending.kindId && provider.status === 'ready');
      if (providerList.length === 0) return;
      queueMicrotask(() => dispose());
      void this.returnTake(pending, providerList);
    });
  }

  private async returnTake(pending: { kindId: string; data: Record<string, any> }, providerList: AuthProvider[]) {
    if (this.returnPending !== pending) return;
    runInAction(() => {
      this.returnPending = undefined;
      this.returnState = { status: 'working', kindId: pending.kindId, providerRef: '', message: '' };
    });
    const kind = this.kindById.get(pending.kindId)!;
    for (const provider of providerList) {
      let result: AuthResult;
      try {
        result = await kind.kind.returnTake!({ provider, data: pending.data, authStore: this });
      } catch (error) {
        result = { code: -1, message: `what came back to the page could not be taken: ${String((error as any)?.message ?? error)}` };
      }
      if (result.code === AUTH_CODE_RETURN_NOT_MINE) continue;
      const data = result.data ?? {};
      const notice: AuthNotice | undefined = data.notice ?? (result.code !== 0 ? { text: result.message, isError: true } : undefined);
      runInAction(() => {
        if (result.code === 0 && data.session) this.signInDone(provider.ref, data.session);
        if (notice) this.noticeByRef.set(provider.ref, notice);
        this.returnState = { status: result.code === 0 ? 'done' : 'failed', kindId: pending.kindId, providerRef: provider.ref, message: result.message };
      });
      // back to where the person left the page: another address than this one is opened (the
      // session and the notice are kept by the browser meanwhile)
      if (data.url && addressIsOther(data.url)) {
        if (notice) noticeKeptWrite(provider.ref, notice);
        globalThis.location.replace(data.url);
        return;
      }
      // what is left to say is said by a sign-in form of the provider: the one standing in the
      // page, or the dialog
      if (notice && !this.isSignedIn(provider.ref) && !(this.panelCountByRef.get(provider.ref) ?? 0)) void this.signInOpen(provider.ref, { intent: notice.intent });
      return;
    }
    runInAction(() => {
      this.returnState = { status: 'failed', kindId: pending.kindId, providerRef: '', message: 'what came back to the page is for no auth provider of it' };
    });
  }

  // what a return left for the sign-in form of a provider, taken once
  noticeTake(ref: string): AuthNotice | undefined {
    const notice = this.noticeByRef.get(ref);
    if (notice) this.noticeByRef.delete(ref);
    return notice;
  }

  // ---------- the sign-in form ----------

  // the state of one sign-in form of a provider, the kind's own: for the dialog, and for a form
  // standing inline in the page. undefined while the provider is not ready
  signInModelCreate(ref: string, options: AuthSignInOption = {}): any {
    const provider = this.providerGet(ref);
    if (provider.status !== 'ready') return undefined;
    const notice = this.noticeTake(ref);
    return this.kindById.get(provider.kindId)?.kind.signInModelCreate?.({
      provider, authStore: this, intent: notice?.intent ?? options.intent ?? 'signIn', notice,
      policy: options.policy ?? '', isSignUpOffered: options.isSignUpOffered !== false,
      wayList: Array.isArray(options.wayList) ? options.wayList.map(String) : [],
    });
  }

  // a sign-in form standing inline in the page registers while it is mounted (AuthSignInPanel)
  panelMount(ref: string): () => void {
    this.panelCountByRef.set(ref, (this.panelCountByRef.get(ref) ?? 0) + 1);
    return () => {
      this.panelCountByRef.set(ref, Math.max(0, (this.panelCountByRef.get(ref) ?? 1) - 1));
    };
  }

  // opens the dialog of the provider's kind; resolves true once the person is signed in, false
  // when the dialog was closed. reason: one line shown in the dialog, why it opened. intent: what
  // it opens for ('signUp': registering, where the kind offers it)
  signInOpen(ref: string, options: { reason?: string } & AuthSignInOption = {}): Promise<boolean> {
    const provider = this.providerGet(ref);
    if (provider.status !== 'ready') return Promise.resolve(false);
    // a link that ended is left first: the tab is whoever was signed in before it, and where
    // somebody was, nobody is asked to sign in
    const sessionNow = this.sessionByRef.get(ref);
    if (sessionNow?.status === 'expired' && sessionNow.identity?.link) {
      this.linkLeave(ref);
      if (this.isSignedIn(ref)) return Promise.resolve(true);
    }
    if (this.dialog && this.dialog.providerRef !== ref) this.dialogResolve(false);
    if (!this.dialog) this.dialog = { providerRef: ref, reason: options.reason ?? '', model: this.signInModelCreate(ref, { intent: options.intent, policy: options.policy, isSignUpOffered: options.isSignUpOffered, wayList: options.wayList }) };
    return new Promise((resolve) => {
      this.dialogResolveList.push(resolve);
    });
  }

  dialogClose() {
    this.dialogResolve(false);
  }

  private dialogResolve(isSignedIn: boolean) {
    this.dialog = undefined;
    const resolveList = this.dialogResolveList;
    this.dialogResolveList = [];
    for (const resolve of resolveList) resolve(isSignedIn);
  }

  // ---------- a second factor asked of a session ----------

  // what a backend refused a request with for the level of the session (a second factor it did not
  // pass, a way it did not begin by: lib/doc-auth-level.js), handed on by whoever sent the request.
  // the kind of the provider asks the person what passes it, in the step-up dialog of the page.
  // Promise<boolean>: true once the session passed it (the request is sent again, once), false when
  // it was not passed (the dialog closed, no such refusal, nothing a kind asks).
  //   isAsked   the person asked for it (a button where the refusal is said): asked even when the
  //             person turned the same refusal away before. otherwise a refusal turned away is not
  //             asked again of the same session, so a page reading in the background asks once
  //   reason    one line said above it, why it is asked (the dialog says the refusal's own otherwise)
  // never for a session of a link: a link is let in as it was issued, or refused (linkMfaRequired)
  levelRefusalTake(ref: string, result: { code?: number; message?: string; data?: any } | undefined, option: { isAsked?: boolean; reason?: string } = {}): Promise<boolean> {
    const refusal = authLevelRefusalRead(result) as AuthLevelRefusal | undefined;
    if (!refusal) return Promise.resolve(false);
    const provider = this.providerGet(ref);
    if (provider.status !== 'ready') return Promise.resolve(false);
    const session = this.sessionByRef.get(ref);
    if (!session || session.status !== 'signedIn' || session.identity?.link) return Promise.resolve(false);
    const stepUpModelCreate = this.kindById.get(provider.kindId)?.kind.stepUpModelCreate;
    if (!stepUpModelCreate) return Promise.resolve(false);
    // one is open: of this provider, whatever it asks, the requests refused meanwhile wait for it (each
    // is refused again when it asked something else, and asks that then); of another, not now
    if (this.stepUp && this.stepUp.providerRef !== ref) return Promise.resolve(false);
    if (!this.stepUp) {
      const declined = this.stepUpDeclinedByRef.get(ref);
      if (!option.isAsked && declined?.sessionMark === sessionMarkGet(session) && declined.keySet.has(authLevelRefusalKeyGet(refusal))) return Promise.resolve(false);
      const reason = String(option.reason ?? '');
      this.stepUp = { providerRef: ref, refusal, reason, model: stepUpModelCreate({ provider, authStore: this, refusal, reason }) };
    }
    return new Promise((resolve) => {
      this.stepUpResolveList.push(resolve);
    });
  }

  // the kind's step-up passed: the session is what the backend asked (the requests waiting for it are
  // sent again)
  stepUpDone(ref: string) {
    if (this.stepUp?.providerRef === ref) this.stepUpResolve(true);
  }

  // the person turned it away (closed the dialog): not asked again of this session unless they ask
  stepUpClose() {
    const stepUp = this.stepUp;
    if (!stepUp) return;
    const session = this.sessionByRef.get(stepUp.providerRef);
    if (session?.status === 'signedIn') {
      const sessionMark = sessionMarkGet(session);
      const declined = this.stepUpDeclinedByRef.get(stepUp.providerRef);
      const keySet = declined?.sessionMark === sessionMark ? declined.keySet : new Set<string>();
      keySet.add(authLevelRefusalKeyGet(stepUp.refusal));
      this.stepUpDeclinedByRef.set(stepUp.providerRef, { sessionMark, keySet });
    }
    this.stepUpResolve(false);
  }

  private stepUpResolve(isPassed: boolean) {
    this.stepUp = undefined;
    const resolveList = this.stepUpResolveList;
    this.stepUpResolveList = [];
    for (const resolve of resolveList) resolve(isPassed);
  }

  // ---------- credentials for consumers ----------

  // a credential of the session of a provider, good now: { token, tokenType, timeExpire }. it
  // never opens a dialog: a consumer that gets -7 says so, and a person decides to sign in.
  // (which consumer may use which session is not decided here yet: every consumer of the page
  // may; the consumer is named so that a policy has what it needs,
  // doc_page_impl_TODO.md#auth-consumer-policy)
  // a credential also says how a request of it is sent, where that is not the usual way:
  // tokenType (the word before the token in Authorization; 'Bearer' when absent) and pathPrefix
  // (put between the address of a backend and the route asked; '' when absent). a session of a
  // link says both, so a backend is asked at the door it opens for links
  //   isFresh   the kind makes the credential anew whatever time the one in hand has left: what
  //             a backend reads from it (the roles of the account) is then of now. asked when a
  //             backend refused for want of a role, or after the roles of the account changed.
  //             not more often than every CREDENTIAL_FRESH_INTERVAL: in between, the one in hand
  credentialGet(ref: string, options: { consumer: AuthConsumer; isFresh?: boolean }): Promise<AuthResult> {
    const provider = this.providerGet(ref);
    if (provider.status === 'loading') return Promise.resolve({ code: AUTH_CODE_SIGN_IN_REQUIRED, message: `the auth provider ${ref} is still being read` });
    if (provider.status !== 'ready') return Promise.resolve({ code: -1, message: provider.message || `${ref} is no auth provider` });
    if (!this.sessionByRef.has(ref)) this.sessionRestore(ref);
    const session = this.sessionByRef.get(ref);
    if (!session || session.status !== 'signedIn') {
      const messageEnded = session?.identity?.link ? AUTH_LINK_ENDED_TEXT : `the session of ${provider.name || ref} ended: sign in again`;
      return Promise.resolve({ code: AUTH_CODE_SIGN_IN_REQUIRED, message: session?.status === 'expired' ? messageEnded : `not signed in to ${provider.name || ref}` });
    }
    this.consumerNote(ref, options.consumer);
    const timeFreshLast = this.credentialTimeFreshByRef.get(ref) ?? 0;
    const isFresh = options.isFresh === true && Date.now() - timeFreshLast > CREDENTIAL_FRESH_INTERVAL;
    const pending = this.credentialPromiseByRef.get(ref);
    if (pending && !isFresh) return pending;
    // a fresh one asked while another is being fetched: made after it, from the session it leaves
    if (pending) return pending.then(() => this.credentialGet(ref, options));
    if (isFresh) this.credentialTimeFreshByRef.set(ref, Date.now());
    const kind = this.kindById.get(provider.kindId)!;
    const promise: Promise<AuthResult> = kind.kind.credentialGet({ config: provider.config, data: session.data, consumer: options.consumer, isFresh }).then((result) => {
      // a link past its end: the page says that it works no more, as when a backend refuses it
      let isLinkEnded = false;
      runInAction(() => {
        const sessionNow = this.sessionByRef.get(ref);
        if (!sessionNow || sessionNow.data !== session.data) return;
        const sessionNext = result.code === 0 ? result.data?.session : undefined;
        if (result.code === AUTH_CODE_SIGN_IN_REQUIRED && sessionNow.identity?.link) {
          isLinkEnded = true;
          this.linkEnd(ref, sessionNow);
        } else if (result.code === AUTH_CODE_SIGN_IN_REQUIRED) {
          this.sessionSet({ ...sessionNow, status: 'expired', message: result.message, data: undefined });
        } else if (sessionNext) {
          this.sessionSet({
            ...sessionNow,
            data: sessionNext.data ?? sessionNow.data,
            timeExpire: sessionNext.timeExpire ?? sessionNow.timeExpire,
            identity: { ...identityEmpty(), ...(sessionNow.identity ?? {}), ...(sessionNext.identity ?? {}) },
          });
        }
      });
      if (isLinkEnded) return { code: AUTH_CODE_SIGN_IN_REQUIRED, message: AUTH_LINK_ENDED_TEXT };
      // the consumer gets the credential; what the kind keeps of the session stays with the layer
      if (result.code !== 0 || !result.data) return { code: result.code, message: result.message };
      const { session: _session, ...credential } = result.data;
      return { code: 0, message: result.message ?? '', data: credential };
    }).catch((error) => ({ code: -1, message: `the credential of ${provider.name || ref} could not be read: ${String(error?.message ?? error)}` })).finally(() => {
      // only its own entry: another session of the provider may have one on its way by now
      if (this.credentialPromiseByRef.get(ref) === promise) this.credentialPromiseByRef.delete(ref);
    });
    this.credentialPromiseByRef.set(ref, promise);
    return promise;
  }

  // the session of a provider read anew from the identity provider: its credential, and with it
  // what the session says of the account (its roles). for whoever just changed the account
  // signed in: Promise<{ code, message }>
  async sessionRefresh(ref: string): Promise<AuthResult> {
    this.credentialTimeFreshByRef.delete(ref);
    const result = await this.credentialGet(ref, { consumer: CONSUMER_LAYER, isFresh: true });
    return { code: result.code, message: result.message };
  }

  // the account signed in to a provider takes what a named sign-up policy of its backend gives
  // (roles): for a place a person may use only with them (the way in of a product), asked once
  // the place was refused. the credential is made anew after, so what was given is in it.
  // Promise<{ code, message, data }>: -3 when the kind has no such thing, -7 when nobody is signed in
  async policyTake(ref: string, policy: string): Promise<AuthResult> {
    const provider = this.providerGet(ref);
    const session = this.sessionByRef.get(ref);
    const kind = this.kindById.get(provider.kindId);
    if (!kind?.kind.policyTake) return { code: -3, message: 'this identity provider has no sign-up policies to take' };
    if (!session || session.status !== 'signedIn') return { code: AUTH_CODE_SIGN_IN_REQUIRED, message: 'not signed in' };
    // what a policy gives is given to an account by the person it is of: never through a link
    if (session.identity?.link) return { code: -8, message: 'a link takes no policy' };
    // with a credential that is good now: the kind is handed the session as the layer keeps it after
    const credential = await this.credentialGet(ref, { consumer: CONSUMER_LAYER });
    if (credential.code !== 0) return { code: credential.code, message: credential.message };
    const result = await kind.kind.policyTake({ config: provider.config, data: this.sessionByRef.get(ref)?.data, policy });
    if (result.code === 0) await this.sessionRefresh(ref);
    return result;
  }

  private consumerNote(ref: string, consumer: AuthConsumer) {
    if (consumer === CONSUMER_LAYER) return;
    const list = this.consumerListByRef.get(ref) ?? [];
    const one = list.find((other) => other.kind === consumer.kind && other.id === consumer.id);
    // a consumer already noted is not written again: reading a credential must not re-render
    if (one) return;
    runInAction(() => {
      this.consumerListByRef.set(ref, [...list, { ...consumer, timeLast: Date.now() }]);
    });
  }

  consumerListGet(ref: string): (AuthConsumer & { timeLast: number })[] {
    return this.consumerListByRef.get(ref) ?? [];
  }
}

// one session as a step-up turned away is remembered for: the person and the moment it began (a
// session of its own after a sign-in or a step-up asks again)
function sessionMarkGet(session: AuthSession): string {
  return `${session.identity?.subject ?? ''}|${session.timeSignedIn}`;
}

// ---------- what the browser keeps of a session ----------

function storageGet(keep: 'local' | 'session'): Storage | undefined {
  try {
    return keep === 'local' ? globalThis.localStorage : globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

function keptRead(keep: 'local' | 'session', ref: string): any | undefined {
  try {
    const text = storageGet(keep)?.getItem(`${SESSION_KEY_PREFIX}${ref}`);
    return text ? JSON.parse(text) : undefined;
  } catch {
    return undefined;
  }
}

function keptWrite(keep: 'local' | 'session', ref: string, value: any) {
  try {
    storageGet(keep)?.setItem(`${SESSION_KEY_PREFIX}${ref}`, JSON.stringify(value));
  } catch {
    // a browser refusing storage: the session lasts while the page is open
  }
}

function keptRemove(keep: 'local' | 'session', ref: string) {
  try {
    storageGet(keep)?.removeItem(`${SESSION_KEY_PREFIX}${ref}`);
  } catch {
    // nothing kept
  }
}

// ---------- the address a person came back to ----------

// the parameters an auth kind read off the address are its own: taken off, so a reload does not
// take them again and the address is the page's
function addressParamRemove(paramList: string[]) {
  if (paramList.length === 0 || typeof globalThis.history?.replaceState !== 'function') return;
  try {
    const url = new URL(globalThis.location.href);
    for (const name of paramList) url.searchParams.delete(name);
    globalThis.history.replaceState(globalThis.history.state, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // an address that does not read: left as it is
  }
}

function addressIsOther(urlText: string): boolean {
  try {
    const next = new URL(urlText, globalThis.location.href);
    const now = new URL(globalThis.location.href);
    return next.origin === now.origin && `${next.pathname}${next.search}${next.hash}` !== `${now.pathname}${now.search}${now.hash}`;
  } catch {
    return false;
  }
}

function noticeKeptWrite(ref: string, notice: AuthNotice) {
  try {
    storageGet('session')?.setItem(`${NOTICE_KEY_PREFIX}${ref}`, JSON.stringify(notice));
  } catch {
    // a browser refusing storage: the notice is not said after the reload
  }
}

function noticeKeptTake(): [string, AuthNotice][] {
  const list: [string, AuthNotice][] = [];
  try {
    const storage = storageGet('session');
    if (!storage) return list;
    for (let index = storage.length - 1; index >= 0; index -= 1) {
      const key = storage.key(index);
      if (!key?.startsWith(NOTICE_KEY_PREFIX)) continue;
      const notice = JSON.parse(storage.getItem(key) ?? 'null');
      storage.removeItem(key);
      if (notice?.text) list.push([key.slice(NOTICE_KEY_PREFIX.length), notice]);
    }
  } catch {
    // nothing kept
  }
  return list;
}
