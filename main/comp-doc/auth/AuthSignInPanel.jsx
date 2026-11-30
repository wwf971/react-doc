import { useEffect, useMemo } from 'react';
import { observer } from 'mobx-react-lite';
import { useDocStores } from '../../frontend/src/store/context.js';
import './DocAuth.css';

// The sign-in form of an auth provider standing inline in the page, where a place of the page IS
// the way in (the landing of a portal), instead of a dialog over it
// (doc_page_impl_auth.md#signing-in). What it draws is the component of the provider's auth kind
// over a state of its own, the same as the dialog draws: so registering, a forgotten password and a
// second factor are steps here too, and what a return to the page left to say (a confirmed
// address) is said here.
//
//   providerRef   the auth provider (frontend:{id})
//   intent        what the form opens for: 'signIn' (default) or 'signUp'
//   reason        one line above the form, why it is here
//   policy        the sign-up policy a person registers under at this place, by its name (a name
//                 the backend of the provider knows; '': its general one)
//   isSignUpOffered   false: nobody registers at this place (the form only signs in)
//
// It shows nothing once the person is signed in: what stands there then is its host's to draw.
export const AuthSignInPanel = observer(function AuthSignInPanel({ providerRef, intent = 'signIn', reason = '', policy = '', isSignUpOffered = true, className = '' }) {
  const { authStore } = useDocStores();
  const provider = authStore?.providerGet(providerRef);
  const status = provider?.status ?? 'missing';
  // one state per provider and what the place says of the form, made once the provider is ready
  const model = useMemo(
    () => (status === 'ready' ? authStore.signInModelCreate(providerRef, { intent, policy, isSignUpOffered }) : undefined),
    [authStore, providerRef, intent, policy, isSignUpOffered, status],
  );
  useEffect(() => (authStore && providerRef ? authStore.panelMount(providerRef) : undefined), [authStore, providerRef]);
  // what a return to the page left for this provider, said by this form
  const notice = authStore?.noticeByRef.get(providerRef);
  useEffect(() => {
    if (!notice || !model) return;
    model.noticeApply?.(authStore.noticeTake(providerRef));
  }, [authStore, providerRef, notice, model]);
  if (!authStore) return <div className="doc-auth-message" data-error>the page has no auth layer</div>;
  if (status === 'loading') return <div className={`doc-auth-panel ${className}`.trim()}><div className="doc-auth-message">Reading the auth provider</div></div>;
  if (status !== 'ready') return <div className={`doc-auth-panel ${className}`.trim()}><div className="doc-auth-message" data-error>{provider?.message || `${providerRef} is no auth provider`}</div></div>;
  if (authStore.sessionGet(providerRef).status === 'signedIn') return null;
  const SignInComp = authStore.kindById.get(provider.kindId)?.kind.SignInComp;
  return (
    <div className={`doc-auth-panel ${className}`.trim()}>
      {reason ? <div className="doc-auth-reason">{reason}</div> : null}
      {SignInComp
        ? <SignInComp model={model} provider={provider} authStore={authStore} reason={reason} />
        : <div className="doc-auth-message" data-error>no auth kind of this page signs in to {providerRef}</div>}
    </div>
  );
});
