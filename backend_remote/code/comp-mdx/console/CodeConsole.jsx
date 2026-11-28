import { useEffect, useMemo } from 'react';
import { observer } from 'mobx-react-lite';
import { House, LoaderCircle, RefreshCw } from 'lucide-react';
import { AuthSessionLine, useCompStateStore, useDocStores } from '@wwf971/react-doc';
import { PathNavStore, pathNavBuild } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/PathNav.js';
import { PathNavBar } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/PathNavBar.jsx';
import { countText, placeBuild, placeRead } from './code-format.js';
import { CodeDialog, CodeMenu } from './CodeDialog.jsx';
import { codeNavProviderBuild, parseKindDefaultGet } from './CodeNav.js';
import { PlaceLibrary, PlaceLibraryList, PlaceParse, PlaceParseList } from './CodePlaceLibrary.jsx';
import { PlaceActionList, PlaceCommit, PlaceCommitList, PlaceRepo, PlaceRepoList, PlaceRoot } from './CodePlaceSource.jsx';
import { ACCESS_ERROR, ACCESS_OK, ACCESS_REFUSED, ACCESS_SIGNED_OUT, CodeStore } from './CodeStore.js';
import './RemoteCode.css';

// The console of a code service (doc/README.md#the-console): the resources an account holds at
// the service, walked by their places, and the actions on them. The same console is a mode of the
// object in a document (RemoteCodeConsole) and the body of its portal (portal/CodePortal.jsx).
//
//   ┌ [leading] ← → ↑  ⌂ › Commits › f0ac1f5653 › package › cloud-dev-vis   [1 action] [⟳] [who] [trailing] ┐
//   ├ what the last write was told                                                                          ┤
//   │ the place: a table of what lies there, a click entering a thing or doing its main thing               │
//   └───────────────────────────────────────────────────────────────────────────────────────────────────────┘
//
//   service      the api of the object (config.objectFrontend): its entry names the service
//                (metadata.remoteCode: { url, authProvider })
//   config       the config of the component: its state is kept by it across mounts
//   place        the host keeping where the reader is (a portal: its address) gives { at, atSet };
//                without it the console keeps the place itself
//   barLeading, barTrailing   what the host stands at the two ends of the bar (the switcher of portals)
//   onDocOpen    the documents of the page, where the host has a way to them
//
// Before anything of the account is read, the console says whether the session is served, and why
// not: nobody signed in, the role missing, no authenticator app, a session older than the app. It
// asks the service; what the page knows of the session is only for what it shows.

const SIGN_IN_REASON = 'The code service is used with the session of an account.';

export const CodeConsole = observer(function CodeConsole({ service, config = {}, place, barLeading, barTrailing, onDocOpen }) {
	const stores = useDocStores();
	const { authStore } = stores;
	const store = useCompStateStore(config, 'remoteCode', () => new CodeStore());
	const navStore = useCompStateStore(config, 'remoteCodeNav', () => new PathNavStore({ path: place?.at || '/' }));
	const remote = service.object?.metadata?.remoteCode ?? {};
	const url = String(remote.url ?? '');
	const providerRef = String(remote.authProvider ?? '');
	const serviceName = service.object?.name || 'Code service';
	const session = providerRef && authStore ? authStore.sessionGet(providerRef) : undefined;
	const sessionKey = `${session?.status ?? ''}|${session?.identity?.subject ?? ''}`;

	useEffect(() => {
		store.connect({ url, providerRef, authStore, clientInstanceIdGet: () => stores.assetRemoteStore?.clientInstanceId ?? '' });
		store.start();
		return () => store.stop();
	}, [store, url, providerRef, authStore, stores]);
	// read when the console opens, and again whenever another account is signed in (or none)
	useEffect(() => { if (url) void store.load(); }, [store, url, providerRef, sessionKey]);

	const provider = useMemo(() => codeNavProviderBuild(store, serviceName), [store, serviceName]);
	const nav = pathNavBuild(navStore, provider);
	const pathCurrent = nav.pathCurrent;
	// a host keeping the place (the address of a portal): what it says is shown, and what is shown is said to it
	const atHost = place ? place.at || '/' : undefined;
	useEffect(() => {
		if (atHost !== undefined && atHost !== navStore.pathCurrent) navStore.go(navStore.pathCurrent, atHost);
	}, [atHost, navStore]);
	useEffect(() => {
		if (atHost !== undefined && atHost !== pathCurrent && navStore.pathCurrent !== atHost) place.atSet(pathCurrent === '/' ? '' : pathCurrent);
	}, [pathCurrent]);  // eslint-disable-line react-hooks/exhaustive-deps
	const go = (path) => void nav.pathSet(path);

	const openCount = store.actionOpenCount;
	const trailing = (
		<>
			{openCount > 0 ? (
				<button type="button" className="remote-code-activity" title="Actions the service is working on" onClick={() => go(placeBuild('action'))}>
					<LoaderCircle size={12} aria-hidden="true" className="doc-spin" /><span>{countText(openCount, 'action', 'actions')}</span>
				</button>
			) : null}
			<button type="button" className="doc-button-icon is-panel" title="Read everything again" aria-label="Read again" disabled={!url || store.isReading} onClick={() => void store.load()}>
				<RefreshCw size={14} aria-hidden="true" className={store.isReading ? 'doc-spin' : undefined} />
			</button>
			{providerRef ? <AuthSessionLine providerRef={providerRef} reason={SIGN_IN_REASON} isNameShown={false} /> : null}
			{barTrailing}
		</>
	);
	return (
		<div className="remote-code not-prose">
			<div className="remote-code-bar">
				{barLeading}
				<PathNavBar nav={nav} label="Place in the code service" rootIcon={House} className="remote-code-path" trailing={trailing} />
			</div>
			<div className="remote-code-note" data-error={store.note.isError ? '' : undefined} role="status">{store.note.text}</div>
			<div className="remote-code-body">
				{store.isServed
					? <CodePlace store={store} go={go} path={pathCurrent} />
					: <CodeAccess store={store} url={url} providerRef={providerRef} authStore={authStore} onDocOpen={onDocOpen} />}
			</div>
			<CodeMenu store={store} go={go} />
			<CodeDialog store={store} go={go} />
		</div>
	);
});

// what lies at a path
const CodePlace = observer(function CodePlace({ store, go, path }) {
	const place = placeRead(path);
	if (!place.section) return <PlaceRoot store={store} go={go} />;
	if (place.section === 'action') return <PlaceActionList store={store} />;
	if (place.section === 'repo') return place.id ? <PlaceRepo store={store} go={go} repoId={place.id} /> : <PlaceRepoList store={store} go={go} />;
	if (place.section === 'commit') {
		if (!place.id) return <PlaceCommitList store={store} go={go} />;
		return <PlaceCommit store={store} go={go} commitId={place.id} pathList={place.rest} view={store.commitView} viewSet={store.commitViewSet} />;
	}
	if (place.section === 'parse') {
		if (!place.id) return <PlaceParseList store={store} go={go} />;
		return <PlaceParse store={store} go={go} parseId={place.id} kind={place.rest[0] ?? parseKindDefaultGet(store.parseGet(place.id))} />;
	}
	if (place.section === 'library') return place.id ? <PlaceLibrary store={store} go={go} libraryId={place.id} /> : <PlaceLibraryList store={store} go={go} />;
	return null;
});

// why nothing of the account is shown yet, and the one thing to do about it
const CodeAccess = observer(function CodeAccess({ store, url, providerRef, authStore, onDocOpen }) {
	const { service, access } = store;
	const role = service.data?.roleAccess ?? '';
	const isMfa = Boolean(service.data?.isMfaRequired);
	const signIn = () => void authStore?.signInOpen(providerRef, { reason: SIGN_IN_REASON });
	const frame = (title, says, buttonList = null, isError = false) => (
		<div className="remote-code-access">
			<div className="remote-code-access-title" data-error={isError ? '' : undefined}>{title}</div>
			<div className="remote-code-access-says">{says}</div>
			{buttonList ? <div className="remote-code-access-act">{buttonList}</div> : null}
		</div>
	);
	const readAgain = <button key="read" type="button" className="doc-button" onClick={() => void store.load()}>Read again</button>;
	const docOpen = onDocOpen ? <button key="doc" type="button" className="doc-button" onClick={onDocOpen}>Open the documents</button> : null;
	if (!url) return frame('No code service is named', <>The entry of this object says where its service is reached: <code>metadata.remoteCode</code> holds <code>url</code>, and <code>authProvider</code> (the auth provider whose session it is used with).</>);
	if (service.state === 'error') return frame('The code service was not reached', <>{service.message}<br />{url}</>, [readAgain], true);
	if (service.state !== 'ready') return frame('Reaching the code service', url);
	const rule = `${role ? `The service is used by an account holding the role ${role}` : 'The service is used by an account'}${isMfa ? ', with a session that passed MFA (the code of an authenticator app)' : ''}.`;
	if (access.state === ACCESS_SIGNED_OUT) return frame('Nobody is signed in', rule, [<button key="in" type="button" className="doc-button" data-primary onClick={signIn}>Sign in</button>]);
	if (access.state === ACCESS_REFUSED) {
		if (access.reason === 'roleRequired') return frame(`The account does not hold the role ${role}`, <>An account admin gives the role, in the account console. Once it is given, read again: nobody has to sign in again for a role.</>, [readAgain]);
		if (access.reason === 'mfaSetupRequired') return frame('The account has no authenticator app', <>This service is used with MFA only. Turn on an authenticator app for the account (the session of the account, in the documents of this page), then sign in again with its code.</>, [docOpen, readAgain]);
		if (access.reason === 'mfaSignInRequired') return frame('This session did not pass MFA', <>It began before the authenticator app of the account was on. Sign in again, with the code of the app.</>, [<button key="in" type="button" className="doc-button" data-primary onClick={signIn}>Sign in again</button>]);
		return frame('The service refused the account', access.message, [readAgain], true);
	}
	if (access.state === ACCESS_ERROR) return frame('The service did not answer as expected', access.message, [readAgain], true);
	if (access.state === ACCESS_OK) return frame('Reading what the account holds', url);
	return frame('Reading what the account holds', rule);
});
