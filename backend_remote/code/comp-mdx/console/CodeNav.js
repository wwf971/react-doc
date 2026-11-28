import { KIND_BY_ID, KIND_LIST, placeBuild, placeRead, shaShort } from './code-format.js';

// The places of the console as a tree of paths, for the path-based view of cloud-dev-vis
// (PathNav.js: pathNavBuild, PathNavBar). A place is what the console shows at one time:
//
//   /                              the service: its resources and how they hold together
//   /repo                          the repositories            /repo/{repoId}        one of them
//   /commit                        the commits                 /commit/{commitId}    its files, at the top
//                                                              /commit/{commitId}/a/b   a folder of them
//   /parse                         the parses                  /parse/{parseId}/{kind}  its entries of a kind
//   /library                       the libraries               /library/{libraryId}  one of them
//   /action                        the actions
//
// The tree is read from the state of the console as it is now (CodeStore): a place whose thing is
// gone (a repository removed) is no place, and the view shows the nearest one above it.

export const SECTION_LIST = [
	{ id: 'repo', label: 'Repositories', one: 'repository', many: 'repositories' },
	{ id: 'commit', label: 'Commits', one: 'commit', many: 'commits' },
	{ id: 'parse', label: 'Parses', one: 'parse', many: 'parses' },
	{ id: 'library', label: 'Libraries', one: 'library', many: 'libraries' },
	{ id: 'action', label: 'Actions', one: 'action', many: 'actions' },
];
export const SECTION_BY_ID = Object.fromEntries(SECTION_LIST.map((section) => [section.id, section]));

// the words of a parse: the commit it read, and which parse of that commit it is when there are several
export function parseLabelGet(store, parse) {
	const sameList = store.parseListOfCommit(parse.commitId);
	const index = sameList.length > 1 ? sameList.length - sameList.findIndex((one) => one.parseId === parse.parseId) : 0;
	return `${shaShort(parse.commitSha)}${index ? ` · parse ${index}` : ''}`;
}

// the kind of entries a parse opens on: the first it found something of
export function parseKindDefaultGet(parse) {
	return KIND_LIST.find((kind) => (parse?.countByKind?.[kind.id] ?? 0) > 0)?.id ?? KIND_LIST[0].id;
}

export function codeNavProviderBuild(store, serviceName) {
	const thingGet = ({ section, id }) => {
		if (section === 'repo') return store.repoGet(id);
		if (section === 'commit') return store.commitGet(id);
		if (section === 'parse') return store.parseGet(id);
		if (section === 'library') return store.libraryGet(id);
		return undefined;
	};
	return {
		root: '/',
		isFound: (path) => {
			const place = placeRead(path);
			if (!place.section) return true;
			if (!SECTION_BY_ID[place.section]) return false;
			if (!place.id) return true;
			if (place.section === 'action') return false;
			if (!store.isServed) return true;
			if (!thingGet(place)) return false;
			if (place.section === 'parse') return place.rest.length === 0 || (place.rest.length === 1 && Boolean(KIND_BY_ID[place.rest[0]]));
			return place.section === 'commit' || place.rest.length === 0;
		},
		labelGet: (path) => {
			const place = placeRead(path);
			if (!place.section) return serviceName;
			if (!place.id) return SECTION_BY_ID[place.section]?.label ?? place.section;
			if (place.rest.length > 0) return place.section === 'parse' ? KIND_BY_ID[place.rest[0]]?.label ?? place.rest[0] : place.rest[place.rest.length - 1];
			const thing = thingGet(place);
			if (place.section === 'repo' || place.section === 'library') return thing?.name || place.id;
			if (place.section === 'commit') return shaShort(thing?.sha) || place.id;
			if (place.section === 'parse') return thing ? parseLabelGet(store, thing) : place.id;
			return place.id;
		},
		childListGet: (path) => {
			const place = placeRead(path);
			if (!place.section) return SECTION_LIST.map((section) => ({ path: placeBuild(section.id), label: section.label }));
			if (!place.id) {
				if (place.section === 'repo') return store.repoList.map((repo) => ({ path: placeBuild('repo', repo.repoId), label: repo.name }));
				if (place.section === 'commit') return store.commitList.map((commit) => ({ path: placeBuild('commit', commit.commitId), label: shaShort(commit.sha), description: commit.summary }));
				if (place.section === 'parse') return store.parseList.map((parse) => ({ path: placeBuild('parse', parse.parseId), label: parseLabelGet(store, parse) }));
				if (place.section === 'library') return store.libraryList.map((library) => ({ path: placeBuild('library', library.libraryId), label: library.name }));
				return [];
			}
			if (place.section === 'parse' && place.rest.length === 0) {
				const parse = store.parseGet(place.id);
				return KIND_LIST.filter((kind) => (parse?.countByKind?.[kind.id] ?? 0) > 0).map((kind) => ({ path: placeBuild('parse', place.id, [kind.id]), label: kind.label }));
			}
			if (place.section === 'commit') {
				// the folders below, as far as this folder was read already
				const read = store.fileListByKey.get(`${place.id}|${place.rest.join('/')}`);
				return (read?.itemList ?? []).filter((item) => item.kind === 'dir').map((item) => ({ path: placeBuild('commit', place.id, [...place.rest, item.name]), label: item.name }));
			}
			return [];
		},
	};
}
