// The way in of a target, asked for a visitor who came by a link of an account
// (../../../account-link/doc/README.md#the-deployment-service-a-product): the token of the link is
// what lets in. Nobody signs in, no credential is sent, and no sign-up policy is taken. The page of
// the way in (DeployGate.jsx) draws what this answers.
//
//   gateLinkEnter({ api, authStore, providerRef, key, consumer })
//     api          the client of the deployment service (DeployApi.js: gateLinkEnter)
//     authStore    the auth layer of the page, holding the session of the link
//     providerRef  the auth provider of the way in
//     key          the key of the target
//   -> { outcome, entered }
//        entered     what the service answered ({ code, message, data }), or why no token was there
//        outcome     'entered'    let in: entered.data is the cookie of the target
//                    'linkEnded'  the link works no more (-7): its session ended, the way in offers its sign-in
//                    'refused'    the account of the link may not enter here (-8), or a refusal the
//                                 session of the link outlives
//                    'error'      anything else

export const GATE_LINK_OUTCOME_ENTERED = 'entered';
export const GATE_LINK_OUTCOME_ENDED = 'linkEnded';
export const GATE_LINK_OUTCOME_REFUSED = 'refused';
export const GATE_LINK_OUTCOME_ERROR = 'error';

const CODE_NOT_SIGNED_IN = -7;
const CODE_NOT_ALLOWED = -8;

export async function gateLinkEnter({ api, authStore, providerRef, key, consumer }) {
	const credential = await authStore.credentialGet(providerRef, { consumer });
	const entered = credential.code === 0 ? await api.gateLinkEnter({ key, token: credential.data.token }) : credential;
	if (entered.code === CODE_NOT_SIGNED_IN) {
		// the auth layer is told: a link that is none, revoked or past its end ends its session
		const isEnded = authStore.linkRefusalTake(providerRef, entered) || !authStore.sessionLinkGet(providerRef);
		return { outcome: isEnded ? GATE_LINK_OUTCOME_ENDED : GATE_LINK_OUTCOME_REFUSED, entered };
	}
	if (entered.code === CODE_NOT_ALLOWED) return { outcome: GATE_LINK_OUTCOME_REFUSED, entered };
	return { outcome: entered.code === 0 ? GATE_LINK_OUTCOME_ENTERED : GATE_LINK_OUTCOME_ERROR, entered };
}
