import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { useDocStores } from '../../../../main/frontend/src/store/context.js';
import { AuthSessionLine } from '../../../../main/comp-doc/auth/AuthSessionLine.jsx';
import { PanelPopup } from '../../../../main/comp-doc/popup/PanelPopup.jsx';
import { timeTextDisplay } from '../../../../main/frontend/src/lib/time-text.js';
import { authAccountModelGet } from './AuthAccountModel.js';
import { qrCodeSvgBuild } from './qr-code.js';
import './AwsAuth.css';

// The mode "session" of a Cognito auth provider (doc/README.md#the-auth-provider): who is signed
// in to it on this browser, what the account service knows of them, and the things a person does
// with their own account: signing in and out, the password, the authenticator app, asking for an
// account. It changes no asset of the object, so it reads the same whether its document is read
// or edited. Its state is the model of the provider (AuthAccountModel).
export const AwsAuthSession = observer(function AwsAuthSession({ config = {} }) {
  const service = config.objectFrontend;
  const { authStore } = useDocStores();
  if (!service) return <p className="doc-error">AwsAuthSession is a mode of a Cognito auth provider (ObjectFrontend).</p>;
  if (!authStore) return <p className="doc-error">The page has no auth layer.</p>;
  return <AwsAuthSessionBody authStore={authStore} providerRef={service.ref} />;
});

const AwsAuthSessionBody = observer(function AwsAuthSessionBody({ authStore, providerRef }) {
  const provider = authStore.providerGet(providerRef);
  const model = authAccountModelGet(authStore, providerRef);
  const session = authStore.sessionGet(providerRef);
  const subject = session.status === 'signedIn' ? session.identity?.subject ?? '' : '';
  useEffect(() => {
    model.sessionSync();
  }, [model, subject]);

  if (provider.status === 'loading') return <p className="doc-status">Reading the auth provider</p>;
  if (provider.status !== 'ready') return <p className="doc-error">{provider.name || providerRef}: {provider.message}</p>;
  const { config: providerConfig } = provider;
  const consumerList = authStore.consumerListGet(providerRef);
  return (
    <div className="aws-auth">
      <div className="aws-auth-head">
        <AuthSessionLine providerRef={providerRef} isAccountOffered={false} />
      </div>
      <div className="aws-auth-fact-list">
        <AwsAuthFact label="Identity provider" value={`${provider.kindLabel} · ${providerConfig.userPoolId}`} />
        <AwsAuthFact label="Account service" value={providerConfig.accountApiUrl || 'not named (metadata.auth.accountApiUrl): accounts are managed elsewhere'} />
      </div>
      {session.status === 'signedIn' && session.identity?.link ? (
        <AwsAuthLink session={session} consumerList={consumerList} />
      ) : session.status === 'signedIn' ? (
        <AwsAuthMe model={model} session={session} consumerList={consumerList} />
      ) : (
        <div className="aws-auth-section">
          <div className="aws-auth-note">
            Sign in to use what stands behind this provider. Without an account: create one where the deployment lets you register,
            or ask for one (an account admin approves the request, and a user name with a temporary password arrives by email).
          </div>
          {providerConfig.accountApiUrl ? (
            <div className="aws-auth-button-row">
              <button type="button" className="doc-button" title="Register with an email and a password, where the deployment offers it" onClick={() => void authStore.signInOpen(providerRef, { intent: 'signUp' })}>
                Create an account…
              </button>
              <button
                type="button"
                className="doc-button"
                onClick={() => {
                  void authStore.signInOpen(providerRef);
                  authStore.dialog?.model?.stepSet('request');
                }}
              >
                Ask for an account…
              </button>
            </div>
          ) : null}
        </div>
      )}
      <AwsAuthPasswordPopup model={model} />
      <AwsAuthMfaPopup model={model} owner="session" />
    </div>
  );
});

// the tab uses the account through a link it shared
// (@react-doc/backend_remote/account-link/doc/README.md#a-session-of-a-link): who it acts as, the app
// the link opens, what it gives and until when. Nothing of the account itself is offered here: no
// password, no authenticator app, no roles read again
const AwsAuthLink = observer(function AwsAuthLink({ session, consumerList }) {
  const identity = session.identity ?? {};
  const link = identity.link ?? {};
  return (
    <div className="aws-auth-section">
      <div className="aws-auth-note">
        This tab uses the account through a link it shared. Nothing of the account itself is reached with it: its password, its authenticator app
        and its links stay with whoever signs in to it.
      </div>
      <div className="aws-auth-fact-list">
        <AwsAuthFact label="Acting as" value={identity.name || identity.userName || '—'} />
        <AwsAuthFact label="User name" value={identity.userName || '—'} />
        <AwsAuthFact label="App" value={link.app || '—'} title="The app this link opens: what the account has under it, and nothing else of the account" />
        <AwsAuthFact label="The link gives" value={link.permission === 'edit' ? 'Read and change' : 'Read only'} title={link.permission === 'edit' ? 'You can change what this account has in the app.' : 'You can look, and change nothing.'} />
        <AwsAuthFact label="Valid until" value={link.timeExpire ? timeTextDisplay(link.timeExpire) : 'no end'} />
        <AwsAuthFact label="Session kept" value="while this tab is open" />
        <AwsAuthFact label="Used by" value={consumerList.length > 0 ? consumerList.map((one) => one.label).join(', ') : 'nothing on this page yet'} title="Whoever asked this session for a credential on this page" />
      </div>
    </div>
  );
});

// what the services make of this session under the requirement of the account (GET /me mfaAccess)
const MFA_ACCESS_TEXT_BY_ID = {
  setupRequired: 'Your account admin requires a second code of this account, and it has nothing to give one with yet: our services refuse it until it has. Set up an authenticator app below.',
  stepUpRequired: 'Your account admin requires a second code of this account, and this session has not given one yet: our services refuse it until it does. Enter the code of your authenticator app.',
  signInRequired: 'This session began before your account could give its second code (before the requirement, or before its app was turned on): our services refuse it. Sign in again, with the code of the app.',
};

// what the account service and the user pool say of the person signed in, and what they can change
const AwsAuthMe = observer(function AwsAuthMe({ model, session, consumerList }) {
  const { me } = model;
  const user = me.user;
  const identity = session.identity ?? {};
  // the roles the session carries: what a service reads from its credential. the account
  // service may know of a role given since; Read again brings the session up to it
  const roleList = identity.roleList ?? user?.groupList ?? [];
  const mfaAccess = user?.mfaAccess ?? 'ok';
  return (
    <>
      <div className="aws-auth-section">
        <div className="aws-auth-fact-list">
          <AwsAuthFact label="User name" value={user?.userName || identity.userName || '—'} />
          <AwsAuthFact label="Name" value={user?.name || identity.name || '—'} />
          <AwsAuthFact label="Email" value={user?.email || identity.email || '—'} />
          <AwsAuthFact label="User id" value={user?.userId || identity.userId || (me.status === 'loading' ? 'reading' : '—')} title="The id our services keep data under: it stays when another identity is linked to the person" isFigure />
          <AwsAuthFact label="Roles" value={roleList.length > 0 ? roleList.join(', ') : 'none'} />
          <AwsAuthFact label="Signs in with" value={signInWayText(user)} title="The identities bound to this one user: whichever a person signs in with, the user id and what is kept under it are the same" />
          <AwsAuthFact label="Session kept" value={session.keep === 'local' ? 'on this browser, until signing out' : 'while this tab is open'} />
          <AwsAuthFact label="Used by" value={consumerList.length > 0 ? consumerList.map((one) => one.label).join(', ') : 'nothing on this page yet'} title="Whoever asked this session for a credential on this page" />
        </div>
        {MFA_ACCESS_TEXT_BY_ID[mfaAccess] ? <div className="doc-auth-reason" role="status">{MFA_ACCESS_TEXT_BY_ID[mfaAccess]}</div> : null}
        <div className="aws-auth-message" {...(me.status === 'error' ? { 'data-error': true } : {})}>{me.status === 'error' ? me.message : ''}</div>
        <div className="aws-auth-button-row">
          {mfaAccess === 'signInRequired' ? <button type="button" className="doc-button" data-primary onClick={() => void model.signInAgain()}>Sign in again</button> : null}
          {mfaAccess === 'stepUpRequired' ? <button type="button" className="doc-button" data-primary onClick={() => void model.stepUpOpen()}>Enter a code…</button> : null}
          <button type="button" className="doc-button" onClick={() => model.passwordOpen()}>Change the password…</button>
          <button type="button" className="doc-button" disabled={me.status === 'loading'} title="reads the session anew: a role given to the account since it signed in is carried from now on" onClick={() => void model.sessionRenew()}>Read again</button>
        </div>
      </div>
      <AwsAuthSecondCode model={model} />
    </>
  );
});

// the second codes of the account, the two kinds told apart: the code of an authenticator app the
// pool asks at EVERY sign-in, and the authenticator for apps, asked only where an app or a service
// asks a second code; and what this session began with and passed
const AwsAuthSecondCode = observer(function AwsAuthSecondCode({ model }) {
  const { me, authenticator } = model;
  const user = me.user;
  const isMfaEnabled = me.isMfaEnabled;
  const signInText = isMfaEnabled === undefined ? 'reading' : isMfaEnabled ? 'on: the code of your authenticator app is asked after the password, every time' : 'off';
  const isSet = user?.isAuthenticatorSet === true;
  const appText = !user ? 'reading' : isSet
    ? `set up${user.timeAuthenticatorSet ? ` ${timeTextDisplay(user.timeAuthenticatorSet)}` : ''}: asked only where a second code is needed`
    : 'not set up';
  const isChanging = authenticator.isPending || me.status === 'loading';
  return (
    <div className="aws-auth-section">
      <div className="aws-auth-section-title">Second code</div>
      <div className="aws-auth-fact-list">
        {user?.isMfaRequired ? <AwsAuthFact label="Required" value={`by your account admin${user.timeMfaRequired ? ` since ${timeTextDisplay(user.timeMfaRequired)}` : ''}`} title="Our services serve this account only with a session that gave a second code" /> : null}
        <AwsAuthFact label="At every sign-in" value={signInText} title="The authenticator app the user pool asks after the password at every sign-in, through every app" />
        <AwsAuthFact label="For apps" value={appText} title="An authenticator app kept by the account service: an app, a service or your account admin that asks a second code takes its code, once per session" />
        <AwsAuthFact label="This session" value={sessionLevelText(user)} title="How this session began, and the second codes it gave since" />
      </div>
      {authenticator.confirm === 'remove' ? (
        <div className="aws-auth-confirm-row">
          <span>Remove the authenticator for apps? Apps that ask a second code will then ask another one, or ask you to set one up again.</span>
          <button type="button" className="doc-button" data-danger onClick={() => void model.authenticatorRemove()}>Remove</button>
          <button type="button" className="doc-button" onClick={() => model.authenticatorConfirmSet('')}>Keep it</button>
        </div>
      ) : null}
      <div className="aws-auth-message" {...(authenticator.isError ? { 'data-error': true } : {})}>{authenticator.message}</div>
      <div className="aws-auth-button-row">
        {isSet ? (
          <>
            <button type="button" className="doc-button" disabled={isChanging} onClick={() => void model.authenticatorSetUp()}>Set up a new one…</button>
            <button type="button" className="doc-button" disabled={isChanging} onClick={() => model.authenticatorConfirmSet('remove')}>Remove…</button>
          </>
        ) : (
          <button type="button" className="doc-button" disabled={isChanging || !user} title={!user ? 'Waiting for the account service' : ''} onClick={() => void model.authenticatorSetUp()}>Set up an authenticator for apps…</button>
        )}
        {isMfaEnabled === false ? <button type="button" className="doc-button" onClick={() => void model.mfaOpen('session')}>Turn on the code at every sign-in…</button> : null}
      </div>
    </div>
  );
});

// how a session began and what it passed, in plain words (GET /me session)
const SESSION_WAY_TEXT_BY_ID = { password: 'with the password', emailCode: 'with a code sent to your address', google: 'through Google' };
const SESSION_FACTOR_TEXT_BY_ID = { authenticator: 'the code of an authenticator app', emailCode: 'a code sent to your address' };

function sessionLevelText(user) {
  if (!user) return 'reading';
  const level = user.session;
  if (!level?.way) return '—';
  const began = `began ${SESSION_WAY_TEXT_BY_ID[level.way] ?? level.way}`;
  const passedList = (level.factorList ?? []).map((factor) => SESSION_FACTOR_TEXT_BY_ID[factor] ?? factor);
  return passedList.length > 0 ? `${began}; gave ${passedList.join(' and ')}` : `${began}; no second code given yet`;
}

// the ways the account signs in, of the identities the user table has bound to it (GET /me
// identityList), and which one this session came by
const IDENTITY_WORD_BY_SYSTEM = { cognito: 'a password', google: 'Google' };

function signInWayText(user) {
  if (!user) return 'reading';
  const wordList = (user.identityList ?? []).map((identity) => IDENTITY_WORD_BY_SYSTEM[identity.authSystemType] ?? identity.authSystemType);
  const text = [...new Set(wordList)].join(', ') || '—';
  return user.isSessionFederated ? `${text}; this session came through another identity provider` : text;
}

export function AwsAuthFact({ label, value, title = '', isFigure = false }) {
  return (
    <div className="aws-auth-fact" title={title || undefined}>
      <span className="aws-auth-fact-label">{label}</span>
      <span className="aws-auth-fact-value" {...(isFigure ? { 'data-figure': true } : {})}>{value}</span>
    </div>
  );
}

const AwsAuthPasswordPopup = observer(function AwsAuthPasswordPopup({ model }) {
  const { password } = model;
  const fieldList = [
    { key: 'before', label: 'Password in use', autoComplete: 'current-password' },
    { key: 'next', label: 'New password', autoComplete: 'new-password' },
    { key: 'repeat', label: 'Once more', autoComplete: 'new-password' },
  ];
  return (
    <PanelPopup panelId="awsAuthPassword" title="Change the password" isOpen={password.isOpen} onClose={() => model.passwordClose()} className="doc-auth-popup" bodyClassName="doc-auth-popup-body">
      <form
        className="doc-auth-form"
        onSubmit={(event) => {
          event.preventDefault();
          void model.passwordSubmit();
        }}
      >
        <div className="doc-auth-note">The passwords go to Amazon Cognito and nowhere else.</div>
        {fieldList.map((field) => (
          <label key={field.key} className="doc-auth-field">
            <span className="doc-auth-field-label">{field.label}</span>
            <input className="doc-auth-input" type="password" autoComplete={field.autoComplete} value={password[field.key]} onChange={(event) => model.passwordFieldSet(field.key, event.target.value)} />
          </label>
        ))}
        <div className="doc-auth-message" {...(password.isError ? { 'data-error': true } : {})}>{password.message}</div>
        <div className="doc-auth-button-row">
          <button type="submit" className="doc-button" data-primary disabled={password.isPending}>{password.isPending ? 'Working…' : 'Change the password'}</button>
          <button type="button" className="doc-button" onClick={() => model.passwordClose()}>Close</button>
        </div>
      </form>
    </PanelPopup>
  );
});

// the authenticator app the pool asks at every sign-in turned on: the secret as a QR code and as
// text, then the first code of the app
export const AwsAuthMfaPopup = observer(function AwsAuthMfaPopup({ model, owner = 'session' }) {
  const { mfa } = model;
  return (
    <PanelPopup panelId={`awsAuthMfa-${owner}`} title="Turn on the code at every sign-in" isOpen={mfa.isOpen && mfa.owner === owner} onClose={() => model.mfaClose()} className="doc-auth-popup aws-auth-mfa-popup" bodyClassName="doc-auth-popup-body">
      <form
        className="doc-auth-form"
        onSubmit={(event) => {
          event.preventDefault();
          void model.mfaSubmit();
        }}
      >
        {mfa.status === 'done' ? null : (
          <div className="doc-auth-note">
            Scan the code with an authenticator app (Google Authenticator, 1Password, Authy …), or type the key into it. Then type the 6 digits the app shows.
            From then on the app is asked at every sign-in.
          </div>
        )}
        {mfa.status === 'loading' ? <div className="doc-auth-message">Asking for a key</div> : null}
        {mfa.status === 'ready' ? (
          <>
            <div className="doc-auth-qr" role="img" aria-label="QR code of the key" dangerouslySetInnerHTML={{ __html: qrCodeSvgBuild(mfa.uri) }} />
            <label className="doc-auth-field">
              <span className="doc-auth-field-label">Key</span>
              <span className="doc-auth-secret">{mfa.secret}</span>
            </label>
            <label className="doc-auth-field">
              <span className="doc-auth-field-label">Code of the app</span>
              <input className="doc-auth-input" data-code inputMode="numeric" maxLength={8} autoComplete="one-time-code" autoFocus value={mfa.code} onChange={(event) => model.mfaCodeSet(event.target.value)} />
            </label>
          </>
        ) : null}
        <div className="doc-auth-message" {...(mfa.isError ? { 'data-error': true } : {})}>{mfa.message}</div>
        <div className="doc-auth-button-row">
          {mfa.status === 'ready' ? <button type="submit" className="doc-button" data-primary disabled={mfa.isPending}>{mfa.isPending ? 'Working…' : 'Turn on'}</button> : null}
          <button type="button" className="doc-button" onClick={() => model.mfaClose()}>Close</button>
        </div>
      </form>
    </PanelPopup>
  );
});
