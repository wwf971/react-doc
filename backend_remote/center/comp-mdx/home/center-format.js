import { accessRoleHeld, accessRuleListText, sizeText } from '../../../console/comp-mdx/kit/remote-format.js';

// What the home of a management center says of one service of the backend, worked out of what the
// service answered. Pure, so it is tested without a page (center-format.test.js). Every service of
// the remote backend answers the same two things the home asks (GET /status: what it is and who it
// serves; GET /account: what the account holds), so one reading serves them all.

export const SERVICE_STATE_READING = 'reading';
export const SERVICE_STATE_OK = 'ok';
export const SERVICE_STATE_NOT_NAMED = 'notNamed';
export const SERVICE_STATE_NOT_REACHED = 'notReached';
export const SERVICE_STATE_ROLE = 'roleRequired';
export const SERVICE_STATE_MFA_SETUP = 'mfaSetupRequired';
export const SERVICE_STATE_MFA_SIGN_IN = 'mfaSignInRequired';
export const SERVICE_STATE_MFA_STEP_UP = 'mfaStepUpRequired';
export const SERVICE_STATE_WAY = 'wayNotAllowed';
export const SERVICE_STATE_REFUSED = 'refused';

const CODE_NOT_SIGNED_IN = -7;
const CODE_NOT_ALLOWED = -8;

// the services a center shows, of the metadata of its entry (metadata.remoteCenter.serviceList):
// each with every key, the ones that name no object left out
export function serviceListRead(remote) {
	const keySet = new Set();
	return (Array.isArray(remote?.serviceList) ? remote.serviceList : []).flatMap((one, index) => {
		const object = String(one?.object ?? '');
		const key = String(one?.key ?? '') || `service-${index}`;
		if (!object || keySet.has(key)) return [];
		keySet.add(key);
		return [{
			key,
			object,
			metadataKey: String(one.metadataKey ?? ''),
			portal: String(one.portal ?? ''),
			label: String(one.label ?? key),
			says: String(one.says ?? ''),
			relation: String(one.relation ?? ''),
			factList: (Array.isArray(one.factList) ? one.factList : []).filter((fact) => fact?.key).map((fact) => ({ key: String(fact.key), label: String(fact.label ?? fact.key), format: String(fact.format ?? '') })),
		}];
	});
}

// the state of one service for the account signed in -> { state, says, action, actionLabel? }
//   status    what GET /status answered ({ code, message, data }), undefined while it is asked
//   account   what GET /account answered, undefined while it is asked
//   says      one sentence a person reads; action: what is left to them ('', 'signIn', 'stepUp', 'readAgain')
//             stepUp: the service asks more of the session than who it is (a second code, a way it began):
//             the step-up of the auth layer passes it (actionLabel: the words of its button)
export function serviceStateBuild({ url, status, account, roleList = [] }) {
	if (!url) return { state: SERVICE_STATE_NOT_NAMED, says: 'The page names no address for this service.', action: '' };
	if (!status) return { state: SERVICE_STATE_READING, says: '', action: '' };
	if (status.code !== 0) return { state: SERVICE_STATE_NOT_REACHED, says: status.message || 'The service was not reached.', action: 'readAgain' };
	const ruleList = status.data?.access?.use ?? [];
	const ruleText = accessRuleListText(ruleList);
	if (!account) {
		// said before the service answers: a session whose roles open nothing there
		if (ruleList.length > 0 && !accessRoleHeld(ruleList, roleList)) return roleState(ruleText);
		return { state: SERVICE_STATE_READING, says: '', action: '' };
	}
	if (account.code === 0) return { state: SERVICE_STATE_OK, says: '', action: '' };
	const reason = String(account.data?.reason ?? '');
	if (account.code === CODE_NOT_ALLOWED && reason === 'roleRequired') return roleState(ruleText);
	if (account.code === CODE_NOT_ALLOWED && reason === 'mfaSetupRequired') {
		return { state: SERVICE_STATE_MFA_SETUP, says: 'The role this account holds here is served with a second code only, and the account has nothing to give one with yet: set up an authenticator app.', action: 'stepUp', actionLabel: 'Set up…' };
	}
	if (account.code === CODE_NOT_SIGNED_IN && reason === 'mfaSignInRequired') {
		return { state: SERVICE_STATE_MFA_SIGN_IN, says: 'This session did not pass MFA: sign in again, with the password and the code of the authenticator app.', action: 'stepUp', actionLabel: 'Sign in again…' };
	}
	if (account.code === CODE_NOT_SIGNED_IN && reason === 'mfaStepUpRequired') {
		return { state: SERVICE_STATE_MFA_STEP_UP, says: 'The role this account holds here is served with a second code: this session has not given one yet.', action: 'stepUp', actionLabel: 'Enter a code…' };
	}
	if (account.code === CODE_NOT_SIGNED_IN && reason === 'wayNotAllowed') {
		return { state: SERVICE_STATE_WAY, says: 'This service does not let in the way this session began: sign in again another way.', action: 'stepUp', actionLabel: 'Sign in again…' };
	}
	if (account.code === CODE_NOT_SIGNED_IN) return { state: SERVICE_STATE_MFA_SIGN_IN, says: 'The service did not accept the session: sign in again.', action: 'signIn' };
	return { state: SERVICE_STATE_REFUSED, says: account.message || 'The service refused the account.', action: 'readAgain' };
}

function roleState(ruleText) {
	return {
		state: SERVICE_STATE_ROLE,
		says: `This account holds no role this service serves${ruleText ? ` (it is used by an account holding ${ruleText})` : ''}. An account admin gives a role.`,
		action: 'readAgain',
	};
}

// the facts of a block: what the account of a service says under the keys the center names
export function factListBuild(factList, account) {
	return factList.map((fact) => {
		const value = account?.[fact.key];
		if (value === undefined || value === null) return { label: fact.label, text: '—' };
		return { label: fact.label, text: fact.format === 'size' ? sizeText(value) : String(value) };
	});
}

// who is signed in, in a few words: the name, else the address, else the user name
export function identityText(identity) {
	return String(identity?.name || identity?.email || identity?.userName || '');
}
