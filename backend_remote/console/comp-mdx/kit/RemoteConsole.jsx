import { useEffect, useMemo } from 'react';
import { observer } from 'mobx-react-lite';
import { House, LoaderCircle, RefreshCw } from 'lucide-react';
import { AuthSessionLine, useCompStateStore, useDocStores } from '@wwf971/react-doc';
import { PathNavStore, pathNavBuild } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/PathNav.js';
import { PathNavBar } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/PathNavBar.jsx';
import { countText } from './remote-format.js';
import { RemoteAccess } from './RemoteAccess.jsx';

// The frame of a console of the remote backend (../../doc/README.md): the resources an account
// holds at one service, walked by their places, and the actions on them. The same frame is a mode
// of the object in a document (a block of one height) and the body of its portal (the whole window).
//
//   ┌ [leading] ← → ↑  ⌂ › a place › a thing › a folder         [1 action] [⟳] [who] [trailing] ┐
//   ├ what the last write was told                                                              ┤
//   │ the place: a table of what lies there, a click entering a thing or doing its main thing   │
//   └───────────────────────────────────────────────────────────────────────────────────────────┘
//
//   spec         what one console is (a constant of its package):
//                  stateKey          where the page keeps its state across mounts
//                  metadataKey       where the entry of the object names its service: metadata.{key}
//                                    holds { url, authProvider }
//                  remoteGet         ({ stores, service }) -> { url, authProvider, missingText,
//                                    authMissingText }: a console whose service is NOT named by its
//                                    object says where it is reached itself (a service the doc page
//                                    relies on: what the service layer of the page resolved). It is
//                                    called while the frame draws, so it reads the stores of the page
//                                    as a component does. missingText: what is said while there is no
//                                    url; authMissingText: while the service asks for an account and
//                                    no auth provider is named. Absent: the metadata of the object
//                  word              the service in a sentence ("code service")
//                  nameDefault       what the root of the path is called when the object has no name
//                  storeMake         () -> its store (a class below RemoteConsoleStore)
//                  navProviderBuild  (store, serviceName) -> its places as a tree of paths (PathNav)
//                  Place             ({ store, go, path }) what lies at a path
//                  Overlay           ({ store, go }) its menus and dialogs
//                  className         a class of its own on the frame, for what only it draws
//   service      the api of the object (config.objectFrontend)
//   config       the config of the component: the state is kept by it across mounts
//   place        the host keeping where the reader is (a portal: its address) gives { at, atSet };
//                without it the console keeps the place itself
//   barLeading, barTrailing   what the host stands at the two ends of the bar (the switcher of portals)
//   onDocOpen    the documents of the page, where the host has a way to them
//
// Before anything of the account is read, the console says whether the session is served, and why
// not (RemoteAccess). It asks the service; what the page knows of the session is only for what it shows.

export const RemoteConsole = observer(function RemoteConsole({ spec, service, config = {}, place, barLeading, barTrailing, onDocOpen }) {
	const stores = useDocStores();
	const { authStore } = stores;
	const store = useCompStateStore(config, spec.stateKey, spec.storeMake);
	const navStore = useCompStateStore(config, `${spec.stateKey}Nav`, () => new PathNavStore({ path: place?.at || '/' }));
	// where the service is reached: what the spec resolves, else what the entry of the object names
	const remote = (spec.remoteGet ? spec.remoteGet({ stores, service }) : service.object?.metadata?.[spec.metadataKey]) ?? {};
	const url = String(remote.url ?? '');
	const providerRef = String(remote.authProvider ?? '');
	const authMissingText = String(remote.authMissingText ?? '');
	const serviceName = service.object?.name || spec.nameDefault;
	const signInReason = `The ${spec.word} is used with the session of an account.`;
	const session = providerRef && authStore ? authStore.sessionGet(providerRef) : undefined;
	const sessionKey = `${session?.status ?? ''}|${session?.identity?.subject ?? ''}`;

	useEffect(() => {
		store.connect({ url, providerRef, authStore, authMissingText, clientInstanceIdGet: () => stores.assetRemoteStore?.clientInstanceId ?? '' });
		store.start();
		return () => store.stop();
	}, [store, url, providerRef, authStore, authMissingText, stores]);
	// read when the console opens, and again whenever another account is signed in (or none)
	useEffect(() => { if (url) void store.load(); }, [store, url, providerRef, sessionKey]);

	const provider = useMemo(() => spec.navProviderBuild(store, serviceName), [spec, store, serviceName]);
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
				<button type="button" className="doc-console-activity" title="Actions the service is working on" onClick={() => go('/action')}>
					<LoaderCircle size={12} aria-hidden="true" className="doc-spin" /><span>{countText(openCount, 'action', 'actions')}</span>
				</button>
			) : null}
			<button type="button" className="doc-button-icon is-panel" title="Read everything again" aria-label="Read again" disabled={!url || store.isReading} onClick={() => void store.load()}>
				<RefreshCw size={14} aria-hidden="true" className={store.isReading ? 'doc-spin' : undefined} />
			</button>
			{providerRef ? <AuthSessionLine providerRef={providerRef} reason={signInReason} isNameShown={false} /> : null}
			{barTrailing}
		</>
	);
	const { Place, Overlay } = spec;
	return (
		<div className={`doc-console not-prose${spec.className ? ` ${spec.className}` : ''}`}>
			<div className="doc-console-bar">
				{barLeading}
				<PathNavBar nav={nav} label={`Place in the ${spec.word}`} rootIcon={House} className="doc-console-path" trailing={trailing} />
			</div>
			<div className="doc-console-note" data-error={store.note.isError ? '' : undefined} role="status">{store.note.text}</div>
			<div className="doc-console-body">
				{store.isServed
					? <Place store={store} go={go} path={pathCurrent} />
					: <RemoteAccess store={store} url={url} providerRef={providerRef} authStore={authStore} onDocOpen={onDocOpen} word={spec.word} metadataKey={spec.metadataKey} missingText={remote.missingText} signInReason={signInReason} />}
			</div>
			<Overlay store={store} go={go} />
		</div>
	);
});

// the frame as a block of a document: a box of one height, so walking its places moves nothing
// below it (param.height of the block, in px)
const HEIGHT_DEFAULT = 560;
const HEIGHT_MIN = 320;

export const RemoteConsoleBlock = observer(function RemoteConsoleBlock({ spec, data = {}, config = {} }) {
	const service = config.objectFrontend;
	if (!service) return <p className="doc-error">This component is a mode of a {spec.word} (ObjectFrontend).</p>;
	const height = Math.max(HEIGHT_MIN, Number(data.param?.height) || HEIGHT_DEFAULT);
	return (
		<div className="doc-console-block" style={{ height }}>
			<RemoteConsole spec={spec} service={service} config={config} />
		</div>
	);
});

// the frame as the body of a portal: the whole window, the place the reader is at kept in the
// address of the portal (so a place is a link, and Back and Forward are the browser's). children:
// what stands at the right end of its bar
export const RemoteConsolePortal = observer(function RemoteConsolePortal({ spec, config = {}, barLeading, barTrailing }) {
	const portal = config.portal;
	const service = config.objectFrontend;
	if (!portal || !service) return <p className="doc-error">This component is the portal of a {spec.word}.</p>;
	return (
		<div className="doc-console-portal" data-device={portal.device}>
			<RemoteConsole
				spec={spec}
				service={service}
				config={config}
				place={{ at: portal.at, atSet: portal.atSet }}
				barLeading={barLeading}
				barTrailing={barTrailing}
				onDocOpen={() => portal.docOpen()}
			/>
		</div>
	);
});
