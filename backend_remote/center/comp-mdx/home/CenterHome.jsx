import { useEffect, useMemo } from 'react';
import { observer } from 'mobx-react-lite';
import { ArrowRight, RefreshCw, UserRound } from 'lucide-react';
import { AuthSignInPanel, PortalIcon, useDocStores } from '@wwf971/react-doc';
import { Fact, FactGrid } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import { CenterStore } from './CenterStore.js';
import { factListBuild, identityText, SERVICE_STATE_OK, SERVICE_STATE_READING, serviceListRead } from './center-format.js';
import './RemoteCenter.css';

// The home of a management center (doc/README.md): the one place an account comes in by.
//
//   nobody signed in    the way in: the sign-in form of the auth provider, standing in the page
//                       (registering and another identity provider are steps of that form), beside
//                       what the place keeps
//   signed in           what the account keeps at each service of the backend, as blocks one below
//                       the other with what relates them between; a block opens the portal of its
//                       service. a service that does not serve the account says why, and what to do
//
// It is a mode of the object remote-center.center (a block of a document) and the body of its
// portal (CenterPortal.jsx). It asks the services through the client the consoles share, and knows
// none of them: which ones, and what of their account a block says, is in the entry of the object.
//
//   center    the api of the object (config.objectFrontend)
//   onDocOpen (target) -> the documents opened, a document named; absent in a document
export const CenterHome = observer(function CenterHome({ center, onDocOpen }) {
	const stores = useDocStores();
	const { authStore, objectFrontendStore, portalStore } = stores;
	const remote = center?.object?.metadata?.remoteCenter ?? {};
	const providerRef = String(remote.authProvider ?? '');
	const serviceList = useMemo(() => serviceListRead(remote), [JSON.stringify(remote.serviceList ?? [])]);
	const store = useMemo(() => new CenterStore(), []);
	// where each service is reached: the entry of its own object says it (metadata.{metadataKey}.url)
	const urlByKey = {};
	for (const service of serviceList) {
		const state = objectFrontendStore?.objectGet(service.object);
		urlByKey[service.key] = state?.status === 'found' ? String(state.metadata?.[service.metadataKey]?.url ?? '') : '';
	}
	const signature = JSON.stringify(urlByKey);
	const session = providerRef && authStore ? authStore.sessionGet(providerRef) : undefined;
	const isSignedIn = session?.status === 'signedIn';
	const subject = session?.identity?.subject ?? '';
	useEffect(() => {
		store.connect({ serviceList, urlByKey, providerRef, authStore });
		void store.load();
	}, [store, signature, providerRef, authStore, subject, isSignedIn]);
	if (!center) return <p className="doc-error">This component is a mode of a management center (ObjectFrontend).</p>;
	if (!providerRef) return <p className="doc-error">The entry of this object names no auth provider (metadata.remoteCenter.authProvider).</p>;
	const title = String(remote.title ?? '') || center.object?.name || 'Management center';
	const says = String(remote.says ?? '');
	const portalOpen = (service) => {
		if (service.portal) portalStore?.open?.(`${service.object}/${service.portal}`);
	};
	if (!isSignedIn) {
		return (
			<div className="remote-center" data-state="signedOut">
				<div className="remote-center-way">
					<div className="remote-center-intro">
						<div className="remote-center-title">{title}</div>
						{says ? <div className="doc-console-says">{says}</div> : null}
						<ServiceOutline serviceList={serviceList} portalStore={portalStore} />
					</div>
					<div className="remote-center-card">
						<AuthSignInPanel providerRef={providerRef} />
					</div>
				</div>
			</div>
		);
	}
	const accountOpen = onDocOpen ? () => onDocOpen(String(remote.accountDoc ?? '')) : undefined;
	return (
		<div className="remote-center" data-state="signedIn">
			<div className="remote-center-head">
				<div className="remote-center-who">
					<div className="remote-center-title">{title}</div>
					<div className="doc-console-says">{identityText(session.identity) ? `Signed in as ${identityText(session.identity)}.` : 'Signed in.'} {says}</div>
				</div>
				<div className="remote-center-act">
					{accountOpen ? (
						<button type="button" className="doc-button" title="The account: its password, its authenticator app, what the services know of it" onClick={accountOpen}>
							<UserRound size={12} aria-hidden="true" /><span>Account</span>
						</button>
					) : null}
					<button type="button" className="doc-button-icon is-panel" title="Read everything again" aria-label="Read again" disabled={store.isReading} onClick={() => void store.load()}>
						<RefreshCw size={14} aria-hidden="true" className={store.isReading ? 'doc-spin' : undefined} />
					</button>
					<button type="button" className="doc-button" onClick={() => void authStore.signOut(providerRef)}>Sign out</button>
				</div>
			</div>
			<div className="remote-center-board">
				{serviceList.length === 0 ? <div className="doc-console-list-empty">The entry of this object lists no service (metadata.remoteCenter.serviceList).</div> : null}
				{serviceList.map((service, index) => (
					<ServiceBlock
						key={service.key} store={store} service={service} portalStore={portalStore}
						isLast={index === serviceList.length - 1}
						onOpen={() => portalOpen(service)}
						onSignIn={() => void authStore.signInOpen(providerRef, { reason: `The ${service.label.toLowerCase()} are used with a session that passed MFA.` })}
						onAccountOpen={accountOpen}
					/>
				))}
			</div>
		</div>
	);
});

// what the place keeps, said to somebody who is not signed in yet: the services by their names,
// with what relates each to the next
function ServiceOutline({ serviceList, portalStore }) {
	if (serviceList.length === 0) return null;
	return (
		<div className="remote-center-outline">
			{serviceList.map((service, index) => (
				<div key={service.key} className="remote-center-outline-item" data-last={index === serviceList.length - 1 ? '' : undefined}>
					<ServiceMark service={service} portalStore={portalStore} size={18} />
					<div className="remote-center-outline-text">
						<span className="doc-console-name">{service.label}</span>
						<span className="doc-console-says">{service.says}</span>
					</div>
					{service.relation && index < serviceList.length - 1 ? <div className="remote-center-relation">{service.relation}</div> : null}
				</div>
			))}
		</div>
	);
}

// the icon of the portal a block opens, as the switcher of portals draws it
function ServiceMark({ service, portalStore, size }) {
	const portal = service.portal ? portalStore?.portalGet?.(`${service.object}/${service.portal}`) : undefined;
	return <span className="remote-center-mark">{portal ? <PortalIcon portal={portal} definition={portalStore.compGet?.(portal)?.definition} size={size} /> : null}</span>;
}

const ServiceBlock = observer(function ServiceBlock({ store, service, portalStore, isLast, onOpen, onSignIn, onAccountOpen }) {
	const state = store.stateGet(service.key);
	const account = store.serviceGet(service.key)?.account;
	const isOk = state.state === SERVICE_STATE_OK;
	const factList = factListBuild(service.factList, isOk ? account?.data?.account : undefined);
	return (
		<div className="remote-center-block" data-state={state.state} data-last={isLast ? '' : undefined}>
			<div className="remote-center-block-head">
				<ServiceMark service={service} portalStore={portalStore} size={22} />
				<div className="remote-center-block-name">
					<span className="doc-console-name">{service.label}</span>
					<span className="doc-console-says">{service.says}</span>
				</div>
				<button
					type="button" className="doc-button" data-primary={isOk ? '' : undefined} disabled={!isOk || !service.portal}
					title={isOk ? `Open ${service.label.toLowerCase()}` : state.says || 'Reading what the account holds here'}
					onClick={onOpen}
				>
					<span>Open</span><ArrowRight size={12} aria-hidden="true" />
				</button>
			</div>
			{/* one body of one height whatever the state: the facts, or why there are none */}
			<div className="remote-center-block-body">
				{isOk || state.state === SERVICE_STATE_READING ? (
					<FactGrid>
						{factList.map((fact) => <Fact key={fact.label} label={fact.label}>{state.state === SERVICE_STATE_READING ? '…' : fact.text}</Fact>)}
					</FactGrid>
				) : (
					<div className="remote-center-block-says">
						<span>{state.says}</span>
						<span className="remote-center-block-act">
							{state.action === 'signIn' ? <button type="button" className="doc-button" data-primary onClick={onSignIn}>Sign in again</button> : null}
							{state.action === 'mfaSetup' && onAccountOpen ? <button type="button" className="doc-button" onClick={onAccountOpen}>Open the account</button> : null}
							{state.action ? <button type="button" className="doc-button" onClick={() => void store.serviceLoad(service.key)}>Read again</button> : null}
						</span>
					</div>
				)}
			</div>
			{service.relation && !isLast ? <div className="remote-center-relation">{service.relation}</div> : null}
		</div>
	);
});
