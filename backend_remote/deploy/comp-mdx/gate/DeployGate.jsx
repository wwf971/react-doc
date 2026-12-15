import { useEffect, useMemo, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
	AuthSessionLine, AuthSignInPanel, authLevelActionLabelGet, authLevelRefusalIs, authLevelRefusalTextGet, authLinkDoorAnswerRead, authLinkRefusalTextGet, useDocStores,
} from '@wwf971/react-doc';
import { CODE_NOT_ALLOWED, CODE_NOT_SIGNED_IN, deployApiCreate } from '../console/DeployApi.js';
import { AUDIENCE_SAYS_BY_ID, GATE_INTENT_LABEL_BY_ID, audienceLabelGet, gateCookieBuild, gateDestinationGet, gateHrefGet, gatePlaceRead, gateReturnHrefGet } from '../console/deploy-format.js';
import { GATE_LINK_OUTCOME_ENDED, GATE_LINK_OUTCOME_REFUSED, gateLinkEnter } from './gate-link.js';
import '../console/RemoteDeploy.css';

// The way in of a target of a deployment service that not everybody sees
// (doc/remote-deploy-contract.md#what-a-target-answers): the page a visitor is sent to at
// {target}/__gate/?key={key}&to={path}. It says what is there and for whom, signs the visitor in
// with the auth provider of the object, asks the service whether this account may see it, keeps
// what it answers as a cookie of the target, and goes back to where the visitor wanted to go.
//
//   the address          ?key=   the key of the target        &to=   the path asked for, below it
//                        &gate=  at a product: which of its ways in (its word)
//                        no key: the target the address lies below (gatePlaceRead)
//                        no gate: the default way in of the product (what /gate/info answers then)
//   GET  /gate/info      anybody: what is there, who it is for; a product: its way in
//   POST /gate/enter     the account signed in: a token of that target, or -8 notInAudience, or what
//                        the app of the product asks of the session beyond who it is (a second code, a
//                        way it began: -7/-8 mfaStepUpRequired, mfaSetupRequired, mfaSignInRequired,
//                        wayNotAllowed). the auth layer asks the person that once by itself (its step-up
//                        dialog) and the request is sent again; turned away, the way in says what is asked,
//                        with the button that asks it
//   POST /gate/link/enter   whoever holds a link of an account: the same token, let in by the link
//
// A visitor who came by a link of an account (the address carries ?auth=…link&token=…, taken by the
// auth layer: @react-doc/backend_remote/account-link/doc/README.md#the-page) holds a session of
// that link, and enters by it: the token of the link is sent, nobody signs in, and no sign-up
// policy is taken. A link that works no more is said in words, with the sign-in of the way in
// below it; a link of an account the target does not let in is told so.
//
// Two faces, by what the target shows:
//
//   one deployment   a card: what is there, for whom, and the line that signs in
//   a product        its way in (@react-doc/backend_remote/product/doc/README.md#ways-in): the title
//                    and the line of the way in, and the sign-in form of the provider standing in
//                    the page, opened as the way in says (signing in, or registering under its
//                    sign-up policy). an account signed in that does not hold the role of the
//                    product yet takes what that policy gives, once (the auth layer asks the
//                    backend of the provider: authStore.policyTake), and enters
//
// It is one card, in a document (the mode gate) and in the whole window (the portal Way in,
// DeployGatePortal). A visitor needs no role of the backend: the audience of the deployment, or the
// role of the product, decides. The page keeps nothing but the cookie of the target.
//
//   the entry of the object names the service: metadata.remoteDeploy: { url, authProvider }

const CONSUMER = { kind: 'component', id: 'remote-deploy.gate', label: 'Way in of a deployed site' };
const SIGN_IN_REASON = 'This site is open to some accounts only.';

const STEP_READING = 'reading';
const STEP_NOTHING = 'nothing';
const STEP_SIGN_IN = 'signIn';
const STEP_ENTERING = 'entering';
const STEP_TAKING = 'taking';
const STEP_REFUSED = 'refused';
const STEP_LEVEL = 'level';
const STEP_ENTERED = 'entered';
const STEP_ERROR = 'error';

const REASON_NOT_IN_AUDIENCE = 'notInAudience';
const LINK_NOT_IN_AUDIENCE_SAYS = 'The account of this link may not enter here.';

function Frame({ title, says, isError = false, isProduct = false, children, foot }) {
	return (
		<div className="doc-console not-prose remote-deploy-gate" data-product={isProduct ? '' : undefined}>
			<div className="doc-console-access">
				<div className="doc-console-access-title" data-error={isError ? '' : undefined}>{title}</div>
				{says ? <div className="doc-console-access-says">{says}</div> : null}
				{children ? <div className="doc-console-access-act">{children}</div> : null}
				{foot ? <div className="remote-deploy-gate-foot">{foot}</div> : null}
			</div>
		</div>
	);
}

export const DeployGate = observer(function DeployGate({ config = {} }) {
	const { authStore } = useDocStores();
	const service = config.objectFrontend;
	const remote = service?.object?.metadata?.remoteDeploy ?? {};
	const url = String(remote.url ?? '');
	const providerRef = String(remote.authProvider ?? '');
	// what the address asks for, read once: the page does not follow the address afterwards
	const place = useMemo(() => {
		if (typeof window === 'undefined') return { key: '', host: '', gate: '', to: '', base: '/' };
		return gatePlaceRead({ search: window.location.search, pathname: window.location.pathname, hostname: window.location.hostname });
	}, []);
	const isPlaceNamed = Boolean(place.key || place.host);
	// the place the visitor was sent here from carried a return of the auth layer (a link of an
	// account opened at a page of the product): the way in is opened anew with it as its own, so the
	// auth layer takes it here and the visitor enters by it
	const returnHref = useMemo(() => (typeof window === 'undefined' ? '' : gateReturnHrefGet({ base: place.base, key: place.key, gate: place.gate, to: place.to })), [place]);
	useEffect(() => {
		if (returnHref) window.location.replace(returnHref);
	}, [returnHref]);
	const api = useMemo(() => (url ? deployApiCreate({
		url,
		credentialGet: providerRef && authStore ? () => authStore.credentialGet(providerRef, { consumer: CONSUMER }) : undefined,
		// what the app of the product asks of the session beyond who it is: asked of the person, then sent again
		levelRefusalTake: providerRef && authStore ? (result) => authStore.levelRefusalTake(providerRef, result) : undefined,
	}) : null), [url, providerRef, authStore]);
	const [state, setState] = useState({ step: STEP_READING, info: null, audienceList: [], message: '', refusal: null });
	// the visitor passed what was asked on a click: the way in is asked again
	const [tryCount, setTryCount] = useState(0);
	// what the link the visitor came by was refused with, said above the sign-in. kept apart from
	// the state of one asking: the session of the link ends with the refusal, which asks again
	const [linkSays, setLinkSays] = useState('');
	const session = providerRef && authStore ? authStore.sessionGet(providerRef) : undefined;
	const sessionKey = `${session?.status ?? ''}|${session?.identity?.subject ?? ''}`;
	// who the visitor is is not known yet: what the tab kept is being read, or what the address
	// carried for the provider (a link, the answer of another identity provider) is being taken.
	// nothing is asked before: a visitor who came by a link enters by it, not as whoever is signed in
	const providerStatus = providerRef && authStore ? authStore.providerGet(providerRef).status : '';
	const returnState = authStore?.returnState;
	const isReturning = (returnState?.status === 'waiting' || returnState?.status === 'working') && providerStatus === 'ready' && returnState.kindId === authStore.providerGet(providerRef).kindId;
	const isSessionPending = Boolean(providerRef && authStore) && (isReturning || ((providerStatus === 'ready' || providerStatus === 'loading') && authStore.sessionIsPending?.(providerRef) === true));
	// the account a sign-up policy was taken for: asked once for each, never in a loop
	const takenKeyRef = useRef('');

	useEffect(() => {
		if (!api || !isPlaceNamed || isSessionPending || returnHref) return undefined;
		let isLive = true;
		const set = (patch) => { if (isLive) setState((before) => ({ ...before, ...patch })); };
		(async () => {
			const [status, info] = await Promise.all([api.statusGet(), api.gateInfo({ key: place.key, host: place.host, gate: place.gate })]);
			if (info.code !== 0) return set({ step: info.code === -3 ? STEP_NOTHING : STEP_ERROR, message: info.message });
			const audienceList = status.code === 0 ? status.data?.audienceList ?? [] : [];
			const key = info.data.key;
			const gateKey = info.data.gate?.key ?? '';
			const isAuthNeeded = (info.data?.auth?.kind ?? 'none') !== 'none';
			if (isAuthNeeded && session?.status !== 'signedIn') return set({ step: STEP_SIGN_IN, info: info.data, audienceList, message: '' });
			set({ step: STEP_ENTERING, info: info.data, audienceList, message: '' });
			// a visitor who holds a link of an account enters by the link: its token is what lets in
			const isLink = Boolean(authStore?.sessionLinkGet?.(providerRef));
			let entered;
			if (isLink) {
				const byLink = await gateLinkEnter({ api, authStore, providerRef, key, consumer: CONSUMER });
				entered = byLink.entered;
				// the link works no more: said in words, and the way in offers its sign-in below them
				if (byLink.outcome === GATE_LINK_OUTCOME_ENDED) {
					setLinkSays(authLinkRefusalTextGet(entered));
					return set({ step: STEP_SIGN_IN });
				}
				if (byLink.outcome === GATE_LINK_OUTCOME_REFUSED) {
					const isNotInAudience = entered.code === CODE_NOT_ALLOWED && entered.data?.reason === REASON_NOT_IN_AUDIENCE;
					// any other refusal in the words of its reason (the account disabled, a link issued before
					// its account had to use a second factor, a service that takes no links)
					return set({ step: STEP_REFUSED, message: isNotInAudience ? LINK_NOT_IN_AUDIENCE_SAYS : authLinkRefusalTextGet(authLinkDoorAnswerRead(entered)) });
				}
			} else {
				entered = await api.gateEnter({ key, gate: gateKey });
			}
			// a product whose way in names a sign-up policy: the account takes what the policy gives
			// (the role of the product), once, and asks again
			const policy = entered.code === CODE_NOT_ALLOWED && entered.data?.reason === REASON_NOT_IN_AUDIENCE ? String(entered.data?.policy ?? '') : '';
			if (policy && authStore && !isLink && takenKeyRef.current !== `${sessionKey}|${policy}`) {
				takenKeyRef.current = `${sessionKey}|${policy}`;
				set({ step: STEP_TAKING });
				let taken = await authStore.policyTake(providerRef, policy);
				// the account itself asks a second code of the session first (its requirement)
				if (authLevelRefusalIs(taken) && await authStore.levelRefusalTake(providerRef, taken)) taken = await authStore.policyTake(providerRef, policy);
				if (authLevelRefusalIs(taken)) return set({ step: STEP_LEVEL, refusal: taken, message: authLevelRefusalTextGet(taken) });
				if (taken.code === CODE_NOT_SIGNED_IN) return set({ step: STEP_SIGN_IN, message: taken.message });
				if (taken.code !== 0) return set({ step: STEP_REFUSED, message: taken.message });
				set({ step: STEP_ENTERING });
				entered = await api.gateEnter({ key, gate: gateKey });
			}
			// what the app asks of the session, turned away: said, with the button that asks it again
			if (!isLink && authLevelRefusalIs(entered)) return set({ step: STEP_LEVEL, refusal: entered, message: authLevelRefusalTextGet(entered) });
			if (entered.code === CODE_NOT_SIGNED_IN) return set({ step: STEP_SIGN_IN, message: entered.message });
			if (entered.code === CODE_NOT_ALLOWED) return set({ step: STEP_REFUSED, message: entered.data?.reason === REASON_NOT_IN_AUDIENCE ? '' : entered.message });
			if (entered.code !== 0) return set({ step: STEP_ERROR, message: entered.message });
			if (!isLive) return undefined;
			// the cookie of the target, then back to where the visitor wanted to go
			document.cookie = gateCookieBuild(entered.data, place.base, window.location.protocol === 'https:');
			set({ step: STEP_ENTERED });
			window.location.replace(gateDestinationGet({ base: place.base, to: place.to, origin: window.location.origin }));
			return undefined;
		})();
		return () => { isLive = false; };
	}, [api, place, sessionKey, isSessionPending, tryCount]);  // eslint-disable-line react-hooks/exhaustive-deps

	if (!service) return <p className="doc-error">This component is a mode of a deployment service (ObjectFrontend).</p>;
	if (!url) return <Frame title="No deployment service is named" says={<>The entry of this object says where its service is reached: <code>metadata.remoteDeploy</code> holds <code>url</code> and <code>authProvider</code>.</>} />;
	if (!isPlaceNamed) return <Frame title="The way in of a site" says="A site that is not open to everybody sends its visitors here, with the site they asked for in the address. This address names none." />;
	const { step, info, audienceList, message } = state;
	const sessionLine = providerRef ? <AuthSessionLine providerRef={providerRef} reason={SIGN_IN_REASON} /> : null;
	// the visitor uses the account of a link: what a refusal says is about the link, not about signing in
	const isLinkSession = Boolean(providerRef && authStore?.sessionLinkGet?.(providerRef));
	const name = info?.name || 'This site';
	if (step === STEP_NOTHING) return <Frame title="Nothing is at that address" says="The site was taken away, or the address is not a site." />;
	if (step === STEP_ERROR) return <Frame title="The way in did not answer as expected" says={message} isError />;
	if (step === STEP_LEVEL) {
		const stepUp = async () => {
			if (await authStore?.levelRefusalTake(providerRef, state.refusal, { isAsked: true })) setTryCount((count) => count + 1);
		};
		return (
			<Frame title={info?.product ? info.product.name : name} says={message} isProduct={Boolean(info?.product)}>
				<button type="button" className="doc-button" data-primary onClick={() => void stepUp()}>{authLevelActionLabelGet(state.refusal)}</button>
				{sessionLine}
			</Frame>
		);
	}
	if (info?.product) return <GateProduct step={step} info={info} place={place} providerRef={providerRef} message={message} linkSays={linkSays} isLinkSession={isLinkSession} sessionLine={sessionLine} />;
	const forWhom = info ? `${audienceLabelGet(audienceList, info.audience)}. ${AUDIENCE_SAYS_BY_ID[info.audience] ?? ''}`.trim() : '';
	if (step === STEP_SIGN_IN) {
		return (
			// the session line of the page is the one way to sign in: it says who is signed in, and offers it
			<Frame title={name} says={<>{linkSays ? <>{linkSays}<br /></> : null}{forWhom}<br />Sign in to see whether it is open to you.</>}>
				{sessionLine}
			</Frame>
		);
	}
	if (step === STEP_REFUSED) {
		return (
			<Frame title={`${name} is not for this account`} isError
				says={isLinkSession
					? <>{message || LINK_NOT_IN_AUDIENCE_SAYS}<br />Leave the link to sign in yourself, or ask whoever shared it.</>
					: <>{forWhom}<br />Sign in as another account, or ask whoever keeps the site.</>}>
				{sessionLine}
			</Frame>
		);
	}
	if (step === STEP_ENTERED) return <Frame title={name} says="Let in. Opening the site." />;
	return <Frame title={info ? name : 'The way in of a site'} says={step === STEP_ENTERING ? 'Asking whether the site is open to this account.' : 'Asking what is at this address.'} />;
});

// the way in of a product: its words, and the sign-in form of the provider standing in the page
function GateProduct({ step, info, place, providerRef, message, linkSays, isLinkSession, sessionLine }) {
	const gate = info.gate;
	const title = gate?.title || info.product.name;
	const says = gate?.says || info.product.says;
	// the other ways in of the product: a person who came to register and has an account, or the other way round
	const otherList = (info.gateList ?? []).filter((one) => one.key !== gate?.key);
	const foot = otherList.length > 0 ? (
		<>
			{otherList.map((one) => (
				<a key={one.key} className="doc-auth-link" href={gateHrefGet({ base: place.base, key: place.key, gate: one.key })}>
					{/* its own title when it has one that says more than the name of the product, else what it is for */}
					{one.title && one.title !== info.product.name ? one.title : GATE_INTENT_LABEL_BY_ID[one.intent] || one.key}
				</a>
			))}
		</>
	) : null;
	if (step === STEP_SIGN_IN) {
		return (
			<Frame title={title} says={says} isProduct foot={foot}>
				{providerRef
					// a way in that names a sign-up policy registers under it; one that names none only signs in
					// reason: what the link the visitor came by was refused with, said above the form
					? <AuthSignInPanel providerRef={providerRef} reason={linkSays} intent={gate?.intent === 'signUp' ? 'signUp' : 'signIn'} policy={gate?.policy ?? ''} isSignUpOffered={Boolean(gate?.policy)} />
					: null}
			</Frame>
		);
	}
	if (step === STEP_REFUSED) {
		return (
			<Frame title={`${info.product.name} is not open to this account`} isProduct isError foot={foot}
				says={<>{message || 'It is for the accounts that were let in.'}<br />{isLinkSession ? 'Leave the link to sign in yourself, or ask whoever shared it.' : 'Sign in as another account, or ask whoever runs it.'}</>}>
				{sessionLine}
			</Frame>
		);
	}
	if (step === STEP_TAKING) return <Frame title={title} says="Setting this account up for it." isProduct />;
	if (step === STEP_ENTERED) return <Frame title={title} says="Let in. Opening it." isProduct />;
	return <Frame title={title} says="Asking whether it is open to this account." isProduct />;
}

// the mode gate of the object: the card as a block of a document
export function RemoteDeployGate(props) {
	return <DeployGate {...props} />;
}

// the portal Way in: the card in the whole window, and nothing else of the page
export const DeployGatePortal = observer(function DeployGatePortal({ config = {} }) {
	return (
		<div className="remote-deploy-gate-portal" data-device={config.portal?.device}>
			<DeployGate config={config} />
		</div>
	);
});
