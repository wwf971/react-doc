import { observer } from 'mobx-react-lite';
import { useDocStores } from '../../frontend/src/store/context.js';
import { PanelPopup } from '../popup/PanelPopup.jsx';
import './DocAuth.css';

// The sign-in dialog of the page (design: doc_page_impl_auth.md#signing-in). The auth layer
// (DocAuthStore) says which provider a person is signing in to and holds the state of the
// dialog; what is drawn inside is the component of the provider's auth kind, so the layer knows
// no identity provider. One dialog at a time, framed like every dialog of the page (moved,
// resized, closed by its button and by Escape).
//
// Beside it, the step-up dialog (doc_page_impl_auth.md#a-second-factor-asked-of-a-session): what a
// backend asked of the session that is signed in (a second code, a way to have begun by), drawn by the
// kind the same way. While the step-up asks the person to sign in again, the sign-in dialog stands in
// its place.
export const DocAuthPopup = observer(function DocAuthPopup() {
  const { authStore } = useDocStores();
  if (!authStore) return null;
  return (
    <>
      <DocAuthSignInPopup authStore={authStore} />
      <DocAuthStepUpPopup authStore={authStore} />
    </>
  );
});

const DocAuthSignInPopup = observer(function DocAuthSignInPopup({ authStore }) {
  const dialog = authStore.dialog;
  if (!dialog) return null;
  const provider = authStore.providerGet(dialog.providerRef);
  const SignInComp = authStore.kindById.get(provider.kindId)?.kind.SignInComp;
  return (
    <PanelPopup
      panelId="authSignIn"
      title={`Sign in: ${provider.name || provider.ref}`}
      isOpen
      onClose={() => authStore.dialogClose()}
      className="doc-auth-popup"
      bodyClassName="doc-auth-popup-body"
    >
      {dialog.reason ? <div className="doc-auth-reason">{dialog.reason}</div> : null}
      {SignInComp
        ? <SignInComp model={dialog.model} provider={provider} authStore={authStore} reason={dialog.reason} />
        : <div className="doc-auth-message" data-error>{provider.message || `no auth kind of this page signs in to ${provider.ref}`}</div>}
    </PanelPopup>
  );
});

const DocAuthStepUpPopup = observer(function DocAuthStepUpPopup({ authStore }) {
  const stepUp = authStore.stepUp;
  if (!stepUp) return null;
  const provider = authStore.providerGet(stepUp.providerRef);
  const StepUpComp = authStore.kindById.get(provider.kindId)?.kind.StepUpComp;
  // the step-up asked the person to sign in again: that dialog stands in its place meanwhile
  const isSignInOpen = authStore.dialog?.providerRef === stepUp.providerRef;
  return (
    <PanelPopup
      panelId="authStepUp"
      title={stepUp.model?.title || `One more step: ${provider.name || provider.ref}`}
      isOpen={!isSignInOpen}
      onClose={() => authStore.stepUpClose()}
      className="doc-auth-popup doc-auth-step-up-popup"
      bodyClassName="doc-auth-popup-body"
    >
      {stepUp.reason ? <div className="doc-auth-reason">{stepUp.reason}</div> : null}
      {StepUpComp
        ? <StepUpComp model={stepUp.model} provider={provider} authStore={authStore} />
        : <div className="doc-auth-message" data-error>{stepUp.refusal.message || 'The service asks more of this session than this page can give.'}</div>}
    </PanelPopup>
  );
});
