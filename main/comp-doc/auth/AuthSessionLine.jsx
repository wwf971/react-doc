import { useState } from 'react';
import { observer } from 'mobx-react-lite';
import { AccountMenu } from '@wwf971/react-comp-misc';
import { LogOut, UserRound } from '../../frontend/UICommon.js';
import { useDocStores } from '../../frontend/src/store/context.js';
import { DOC_MENU_CLASS, DocMenuEntry, docMenuEntryBuild } from '../edit/DocMenu.jsx';
import { ObjectFrontendMode } from '../object-frontend/ObjectFrontendMode.jsx';
import { PanelPopup } from '../popup/PanelPopup.jsx';
import './DocAuth.css';

// Who is signed in to an auth provider, as one control (doc_page_impl_auth.md#who-is-signed-in):
// AccountMenu of react-comp-misc in the look of the page (css/account.css). Signed in, a button with
// the initial and the name opens a menu: who it is, Account… (the account mode of the provider, in a
// dialog), Sign out. Nobody signed in: the same button reads Sign in. Shown wherever a session
// matters: the bar of an app or a console, a storage point of the Asset service tab, the modes of a
// provider, a mode whose data is behind one.
//
// A tab that uses an account through a link it shared (doc_page_impl_auth.md#a-session-of-a-link)
// shows the name of that account with a quiet tag, Shared link (read only where the link only
// reads), and its menu offers one thing: Leave, which forgets the link in this tab. Nothing of the
// account itself is offered: no Account…, no signing out of anybody.
//
//   providerRef        the auth provider (frontend:{id})
//   reason             why a sign-in is asked for here, said in the dialog
//   isNameShown        the name of the provider before it (where several providers may be meant)
//   isAccountOffered   Account… in the menu (false where the account is what is shown already)
export const AuthSessionLine = observer(function AuthSessionLine({ providerRef, reason = '', isNameShown = true, isAccountOffered = true }) {
  const { authStore } = useDocStores();
  const [isAccountOpen, setIsAccountOpen] = useState(false);
  if (!authStore) return <span className="doc-auth-line"><span className="doc-auth-line-text" data-muted>the page has no auth layer</span></span>;
  const provider = authStore.providerGet(providerRef);
  const name = provider.name || providerRef || '(no auth provider)';
  const nameElement = isNameShown ? <span className="doc-auth-line-name" title={`${provider.kindLabel} · ${providerRef}`}>{name}</span> : null;
  if (provider.status !== 'ready' && provider.status !== 'loading') {
    return (
      <span className="doc-auth-line">
        <span className="doc-badge-outline" data-error>auth</span>
        <span className="doc-auth-line-text" title={provider.message}>{provider.message || `${name} is no auth provider`}</span>
      </span>
    );
  }
  const session = authStore.sessionGet(providerRef);
  const identity = session.identity ?? {};
  const who = identity.name || identity.userName || identity.email || '';
  const status = provider.status === 'loading' ? 'loading' : session.status;
  // the link the tab uses the account through, and one that ended (its session says so until it is left)
  const link = status === 'signedIn' ? identity.link : undefined;
  const isLinkEnded = status === 'expired' && Boolean(identity.link);
  const linkTag = link ? (link.permission === 'edit' ? 'Shared link' : 'Shared link · read only') : '';
  const linkTitle = link
    ? `You are using this app as ${who || 'another account'} through a link they shared. ${link.permission === 'edit' ? 'You can change what this account has here.' : 'Read only: you can look, and change nothing.'}`
    : '';
  const accountMode = isAccountOffered && !link ? provider.accountMode : '';
  const itemList = link
    ? [docMenuEntryBuild('leave', LogOut, 'Leave', { title: 'Stop using the link in this tab' })]
    : accountMode ? [docMenuEntryBuild('account', UserRound, 'Account…', { title: 'Your account: its password, its authenticator app, its roles' })] : [];
  return (
    <span className="doc-auth-line">
      {nameElement}
      <AccountMenu
        data={{
          status,
          name: who,
          detail: link ? linkTag : identity.email && identity.email !== who ? identity.email : '',
          itemList,
        }}
        config={{
          className: 'doc-account',
          buttonClassName: 'doc-button',
          menuClassName: `${DOC_MENU_CLASS} doc-account-menu`,
          signOutLabel: <DocMenuEntry Icon={LogOut} text="Sign out" />,
          // a link is left, by its own entry: nobody is signed out
          isSignOutOffered: !link,
          // nobody signed in before: a link that ended reads Sign in, not Sign in again
          ...(isLinkEnded ? { signInAgainLabel: 'Sign in' } : {}),
          title: isLinkEnded ? session.message || 'The link works no more' : status === 'expired' ? 'The session ended: sign in again' : status === 'signedIn' ? linkTitle : reason || undefined,
          minWidth: 180,
        }}
        onEvent={(eventType, eventData) => {
          if (eventType === 'signIn') void authStore.signInOpen(providerRef, { reason });
          if (eventType === 'signOut') void authStore.signOut(providerRef);
          if (eventType === 'itemClick' && eventData?.itemId === 'leave') void authStore.signOut(providerRef);
          if (eventType === 'itemClick' && eventData?.itemId === 'account') setIsAccountOpen(true);
        }}
      />
      {link ? <span className="doc-badge-outline doc-auth-line-link" title={linkTitle}>{linkTag}</span> : null}
      {isLinkEnded ? <span className="doc-badge-outline" data-error title="The link this tab used was revoked, or it has ended">{session.message || 'The link works no more'}</span> : null}
      {accountMode && isAccountOpen ? (
        <PanelPopup panelId={`docAuthAccount-${provider.id}`} title="Account" isOpen onClose={() => setIsAccountOpen(false)} className="doc-auth-popup doc-auth-account-popup" bodyClassName="doc-auth-popup-body">
          <ObjectFrontendMode object={providerRef} mode={accountMode} />
        </PanelPopup>
      ) : null}
    </span>
  );
});
