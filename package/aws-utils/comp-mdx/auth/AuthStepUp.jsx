import { observer } from 'mobx-react-lite';
import { qrCodeSvgBuild } from './qr-code.js';

// The step-up of the kind cognito, drawn in the step-up dialog of the page (contract:
// doc/auth-contract.md#what-an-app-asks): what a backend asked of the session signed in, and the one
// thing to do now. Everything it shows is its model (AuthStepUpModel); every button asks the model.
// The pieces are the page's form pieces (DocAuth.css), as in the sign-in form.
export const AuthStepUp = observer(function AuthStepUp({ model, authStore }) {
  if (!model) return null;
  const { step } = model;
  const submitHandle = (event) => {
    event.preventDefault();
    void model.submit();
  };
  const submitLabel = SUBMIT_LABEL_BY_STEP[step] ?? '';
  // what the step is for: its own words, else what the plan says (unless whoever opened it said why)
  const note = step === 'emailCode'
    ? `A code was sent to ${model.emailDestination || 'the address of your account'}. Type it here; it works for a few minutes.`
    : model.note || (model.reason ? '' : model.plan.says);
  return (
    <form className="doc-auth-form" data-step={step} onSubmit={submitHandle} autoComplete="off">
      {note ? <div className="doc-auth-note">{note}</div> : null}
      {step === 'choose' ? (
        <div className="doc-auth-way-list">
          {model.plan.choiceList.map((choice) => (
            <button key={choice.id} type="button" className="doc-auth-way" data-choice={choice.id} disabled={model.isPending} title={choice.note} onClick={() => void model.choose(choice.id)}>
              {choice.label}
            </button>
          ))}
        </div>
      ) : null}
      {step === 'authenticatorCode' ? <CodeField model={model} label="Code of the app" /> : null}
      {step === 'emailCode' ? <CodeField model={model} label="Code of the email" /> : null}
      {step === 'setupLoading' ? <div className="doc-auth-message">Asking for a key</div> : null}
      {step === 'setupScan' ? (
        <>
          <div className="doc-auth-note">Scan the code with an authenticator app (Google Authenticator, 1Password, Authy …), or type the key into it. Then type the 6 digits the app shows. Its codes are asked where a second code is needed, not at every sign-in.</div>
          <div className="doc-auth-qr" role="img" aria-label="QR code of the key" dangerouslySetInnerHTML={{ __html: qrCodeSvgBuild(model.uri) }} />
          <label className="doc-auth-field">
            <span className="doc-auth-field-label">Key</span>
            <span className="doc-auth-secret">{model.secret}</span>
          </label>
          <CodeField model={model} label="Code of the app" />
        </>
      ) : null}
      <div className="doc-auth-message" {...(model.isError ? { 'data-error': true } : {})}>{model.message}</div>
      <div className="doc-auth-button-row">
        {submitLabel ? <button type="submit" className="doc-button" data-primary disabled={model.isPending}>{model.isPending ? 'Working…' : submitLabel}</button> : null}
        {model.isChoiceOffered && step !== 'choose' ? <button type="button" className="doc-button" disabled={model.isPending} onClick={() => model.back()}>Another way</button> : null}
        <button type="button" className="doc-button" onClick={() => authStore?.stepUpClose()}>Not now</button>
      </div>
      {step === 'emailCode' ? (
        <div className="doc-auth-link-row">
          <button type="button" className="doc-auth-link" disabled={model.isPending} onClick={() => void model.run(() => model.emailSend())}>Send a new code</button>
        </div>
      ) : null}
    </form>
  );
});

const SUBMIT_LABEL_BY_STEP = {
  authenticatorCode: 'Verify',
  emailSend: 'Send me a code',
  emailCode: 'Verify',
  setupScan: 'Set up',
  setupFailed: 'Try again',
  signIn: 'Sign in again',
};

const CodeField = observer(function CodeField({ model, label }) {
  return (
    <label className="doc-auth-field">
      <span className="doc-auth-field-label">{label}</span>
      <input
        className="doc-auth-input"
        data-code
        inputMode="numeric"
        maxLength={8}
        autoComplete="one-time-code"
        autoFocus
        value={model.code}
        onChange={(event) => model.fieldSet('code', event.target.value)}
      />
    </label>
  );
});
