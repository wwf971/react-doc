import { observer } from 'mobx-react-lite';
import { PlaceActionList } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { placeRead } from './code-format.js';
import { CodeDialog, CodeMenu } from './CodeDialog.jsx';
import { codeNavProviderBuild, parseKindDefaultGet } from './CodeNav.js';
import { PlaceLibrary, PlaceLibraryList, PlaceParse, PlaceParseList } from './CodePlaceLibrary.jsx';
import { PlaceCommit, PlaceCommitList, PlaceRepo, PlaceRepoList, PlaceRoot } from './CodePlaceSource.jsx';
import { CodeStore } from './CodeStore.js';
import './RemoteCode.css';

// The console of a code service (doc/README.md#the-console): the resources an account holds at
// the service, walked by their places, and the actions on them. Its frame (the bar with the path,
// the line of the last write, who is served before anything is shown) is the one every console of
// the remote backend has: RemoteConsole of the kit (remote-console), which draws what this file
// says a code console is. The same console is a mode of the object in a document
// (RemoteCodeConsole) and the body of its portal (portal/CodePortal.jsx).
//
//   the entry of the object names the service: metadata.remoteCode: { url, authProvider }

const ACTION_SAYS = 'What the service was asked to do that takes longer than a request: a repository fetched, a commit taken out, a commit parsed. A click shows the log of one.';

// what lies at a path
const CodePlace = observer(function CodePlace({ store, go, path }) {
	const place = placeRead(path);
	if (!place.section) return <PlaceRoot store={store} go={go} />;
	if (place.section === 'action') return <PlaceActionList store={store} says={ACTION_SAYS} />;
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

function CodeOverlay({ store, go }) {
	return (
		<>
			<CodeMenu store={store} go={go} />
			<CodeDialog store={store} go={go} />
		</>
	);
}

export const CODE_CONSOLE = {
	stateKey: 'remoteCode',
	metadataKey: 'remoteCode',
	word: 'code service',
	nameDefault: 'Code service',
	storeMake: () => new CodeStore(),
	navProviderBuild: codeNavProviderBuild,
	Place: CodePlace,
	Overlay: CodeOverlay,
};
