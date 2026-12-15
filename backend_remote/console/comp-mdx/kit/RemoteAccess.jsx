import { observer } from 'mobx-react-lite';
import { authLevelActionLabelGet, authLevelRefusalRead, authLevelRefusalTextGet } from '@wwf971/react-doc';
import { ACCESS_ERROR, ACCESS_OK, ACCESS_REFUSED, ACCESS_SIGNED_OUT } from './RemoteConsoleStore.js';
import { accessRuleListText } from './remote-format.js';

// Why nothing of the account is shown yet, and the one thing to do about it: the service not named,
// not reached, nobody signed in, the role missing, a second code the session did not give (or a way
// it did not begin by: what the service asks of the session, passed through the step-up of the auth
// layer, which the client of the service offers once by itself). Every service of the remote backend says who is served the same way (its status: access, the
// rules an account satisfies one of, each a role with or without MFA; its refusals: a reason), so
// every console says it the same way.
//
//   word          the service in a sentence ("code service")
//   metadataKey   where the entry of the object names it (metadata.{key})
//   missingText   what is said while no service is named, by a console whose service is not named
//                 by its object (spec.remoteGet of RemoteConsole.jsx); absent: the words of the metadata
//   signInReason  what the sign-in dialog of the page says it is for
export const RemoteAccess = observer(function RemoteAccess({ store, url, providerRef, authStore, onDocOpen, word, metadataKey, missingText, signInReason }) {
	const { service, access } = store;
	const ruleList = service.data?.access?.use ?? [];
	const ruleText = accessRuleListText(ruleList);
	const signIn = () => void authStore?.signInOpen(providerRef, { reason: signInReason });
	const frame = (title, says, buttonList = null, isError = false) => (
		<div className="doc-console-access">
			<div className="doc-console-access-title" data-error={isError ? '' : undefined}>{title}</div>
			<div className="doc-console-access-says">{says}</div>
			{buttonList ? <div className="doc-console-access-act">{buttonList}</div> : null}
		</div>
	);
	const readAgain = <button key="read" type="button" className="doc-button" onClick={() => void store.load()}>Read again</button>;
	const docOpen = onDocOpen ? <button key="doc" type="button" className="doc-button" onClick={onDocOpen}>Open the documents</button> : null;
	if (!url) return frame(`No ${word} is named`, missingText || <>The entry of this object says where its service is reached: <code>metadata.{metadataKey}</code> holds <code>url</code>, and <code>authProvider</code> (the auth provider whose session it is used with).</>);
	if (service.state === 'error') return frame(`The ${word} was not reached`, <>{service.message}<br />{url}</>, [readAgain], true);
	if (service.state !== 'ready') return frame(`Reaching the ${word}`, url);
	// a rule without a role and without MFA serves every account: nothing more is to be said of the others
	const isAnyServed = ruleList.some((one) => !one?.role && !one?.isMfaRequired);
	const rule = ruleText && !isAnyServed ? `The service is used by an account holding ${ruleText}.` : 'The service is used by any account signed in.';
	if (access.state === ACCESS_SIGNED_OUT) return frame('Nobody is signed in', rule, [<button key="in" type="button" className="doc-button" data-primary onClick={signIn}>Sign in</button>]);
	if (access.state === ACCESS_REFUSED) {
		if (access.reason === 'roleRequired') return frame('The account holds no role this service serves', <>{rule} An account admin gives a role, in the account console. Once it is given, read again: nobody has to sign in again for a role.</>, [readAgain]);
		// what the service asks of the session beyond who it is: the step-up of the auth layer passes it
		const refusal = authLevelRefusalRead({ code: access.code, message: access.message, data: access.data ?? { reason: access.reason } });
		if (refusal) {
			const stepUp = async () => {
				if (await authStore?.levelRefusalTake(providerRef, { code: access.code, message: access.message, data: access.data ?? { reason: access.reason } }, { isAsked: true })) void store.load();
			};
			const stepUpButton = <button key="step" type="button" className="doc-button" data-primary onClick={() => void stepUp()}>{authLevelActionLabelGet(refusal)}</button>;
			return frame(LEVEL_TITLE_BY_REASON[refusal.reason], authLevelRefusalTextGet(refusal), [stepUpButton, refusal.reason === 'mfaSetupRequired' ? docOpen : null, readAgain]);
		}
		return frame('The service refused the account', access.message, [readAgain], true);
	}
	if (access.state === ACCESS_ERROR) return frame('The service did not answer as expected', access.message, [readAgain], true);
	if (access.state === ACCESS_OK) return frame('Reading what the account holds', url);
	return frame('Reading what the account holds', rule);
});

// what a console says first of a session the service asks more of
const LEVEL_TITLE_BY_REASON = {
	mfaStepUpRequired: 'This session has not given its second code',
	mfaSetupRequired: 'The account has no second code yet',
	mfaSignInRequired: 'This session did not pass MFA',
	wayNotAllowed: 'This session began a way the service does not let in',
};
