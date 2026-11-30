import { observable, runInAction } from 'mobx';
import { READ_LOADING, RemoteConsoleStore, storeObservableMake } from '../../../console/comp-mdx/kit/RemoteConsoleStore.js';
import { codeApiCreate } from './CodeApi.js';
import { ACTION_LABEL_BY_KIND, placeBuild } from './code-format.js';

// The state of the console of one code service (doc/README.md#the-console). What every console of
// the remote backend keeps (what the service is, whether the session is served, the overview and
// its polling while an action is open, the writes, what is open over it) is the store of the kit
// below this one (remote-console: RemoteConsoleStore). Here: what a code service holds, and what
// was read of one place (the files of a folder of a commit, the entries of a parse, what a library
// holds).
//
//   overview        { account, repoList, commitList, parseList, libraryList, actionList }
//   a write (repoAdd, commitExtract, …)        one request, then the overview read again

export { ACCESS_ERROR, ACCESS_OK, ACCESS_REFUSED, ACCESS_SIGNED_OUT, ACCESS_UNKNOWN } from '../../../console/comp-mdx/kit/RemoteConsoleStore.js';

const CONSUMER = { kind: 'component', id: 'remote-code.console', label: 'Code service console' };

// the methods a component calls while it draws: they only read (a place read once is asked for
// after the draw, never during it)
const READ_METHOD_LIST = [
	'repoGet', 'commitGet', 'commitOfShaGet', 'parseGet', 'libraryGet', 'parseListOfCommit', 'libraryListOfParse',
	'fileListGet', 'entryListGet', 'parseInfoGet', 'libraryContentGet',
];

export class CodeStore extends RemoteConsoleStore {
	fileListByKey = new Map();
	entryListByKey = new Map();
	parseInfoById = new Map();
	libraryById = new Map();
	// what a commit shows at its top: its files, or its parses
	commitView = 'file';

	constructor() {
		super({ consumer: CONSUMER, apiCreate: codeApiCreate, metadataKey: 'remoteCode', actionLabelByKind: ACTION_LABEL_BY_KIND });
		storeObservableMake(this, CodeStore, {
			...Object.fromEntries(READ_METHOD_LIST.map((name) => [name, false])),
			fileListByKey: observable.shallow, entryListByKey: observable.shallow, parseInfoById: observable.shallow, libraryById: observable.shallow,
		});
	}

	resourceClear() {
		this.fileListByKey.clear();
		this.entryListByKey.clear();
		this.parseInfoById.clear();
		this.libraryById.clear();
	}

	// an action ended: what a place read of a library may be older than what it holds now
	overviewApply(data, before) {
		const openBefore = before?.actionOpenCount ?? 0;
		if (openBefore > 0 && data.actionOpenCount < openBefore) this.libraryById.clear();
	}

	actionResultPlaceGet(action) {
		if (action.result?.commitId && action.kind === 'commitExtract') return placeBuild('commit', action.result.commitId);
		if (action.result?.parseId) return placeBuild('parse', action.result.parseId);
		if (action.result?.repoId) return placeBuild('repo', action.result.repoId);
		return '';
	}

	// ---------------------------------------------------------------- what it holds

	get repoList() { return this.overview?.repoList ?? []; }
	get commitList() { return this.overview?.commitList ?? []; }
	get parseList() { return this.overview?.parseList ?? []; }
	get libraryList() { return this.overview?.libraryList ?? []; }

	repoGet(repoId) { return this.repoList.find((repo) => repo.repoId === repoId); }
	commitGet(commitId) { return this.commitList.find((commit) => commit.commitId === commitId); }
	commitOfShaGet(sha) { return this.commitList.find((commit) => commit.sha === sha); }
	parseGet(parseId) { return this.parseList.find((parse) => parse.parseId === parseId); }
	libraryGet(libraryId) { return this.libraryList.find((library) => library.libraryId === libraryId); }
	parseListOfCommit(commitId) { return this.parseList.filter((parse) => parse.commitId === commitId); }
	libraryListOfParse(parseId) { return this.libraryList.filter((library) => library.importList.some((one) => one.parseId === parseId)); }

	// ------------------------------------------------------- read per place, once

	fileListGet(commitId, path) {
		const key = `${commitId}|${path}`;
		const read = this.fileListByKey.get(key);
		if (!read) this.readLater(`file|${key}`, () => this.readInto(this.fileListByKey, key, () => this.api.commitFileList({ commitId, path }), (data) => ({ itemList: data.itemList })));
		return read ?? READ_LOADING;
	}

	entryListGet(parseId, kind) {
		const key = `${parseId}|${kind}`;
		const read = this.entryListByKey.get(key);
		if (!read) this.readLater(`entry|${key}`, () => this.readInto(this.entryListByKey, key, () => this.api.parseEntryList({ parseId, kind }), (data) => ({ entryList: data.entryList })));
		return read ?? READ_LOADING;
	}

	parseInfoGet(parseId) {
		const read = this.parseInfoById.get(parseId);
		if (!read) this.readLater(`parse|${parseId}`, () => this.readInto(this.parseInfoById, parseId, () => this.api.parseGet({ parseId }), (data) => ({ problemList: data.problemList })));
		return read ?? READ_LOADING;
	}

	libraryContentGet(libraryId) {
		const read = this.libraryById.get(libraryId);
		if (!read) this.readLater(`library|${libraryId}`, () => this.readInto(this.libraryById, libraryId, () => this.api.libraryGet({ libraryId }), (data) => ({ content: data })));
		return read ?? READ_LOADING;
	}

	// ------------------------------------------------------------------------ writes

	// asked from a dialog (isQuiet): the dialog says what was refused
	repoAdd(url) { return this.write(() => this.api.repoAdd({ url }), { done: 'The repository is being fetched.', isQuiet: true }); }
	repoFetch(repoId) { return this.write(() => this.api.repoFetch({ repoId }), { done: 'The repository is being fetched again.' }); }
	repoRename(repoId, name) { return this.write(() => this.api.repoMetaSet({ repoId, name }), { isQuiet: true }); }
	repoDelete(repoId) { return this.write(() => this.api.repoDelete({ repoId }), { isQuiet: true }); }
	commitExtract(repoId, ref) { return this.write(() => this.api.commitExtract({ repoId, ref }), { done: 'The commit is being taken out.' }); }
	commitDelete(commitId) { return this.write(() => this.api.commitDelete({ commitId }), { isQuiet: true }); }
	parseRun(commitId) { return this.write(() => this.api.parseRun({ commitId }), { done: 'The commit is being parsed.' }); }
	parseDelete(parseId) { return this.write(() => this.api.parseDelete({ parseId }), { isQuiet: true }); }
	libraryCreate(libraryType) { return this.write(() => this.api.libraryCreate({ libraryType })); }
	libraryDelete(libraryId) { return this.write(() => this.api.libraryDelete({ libraryId }), { isQuiet: true }); }

	async libraryMetaSet(libraryId, patch) {
		const result = await this.write(() => this.api.libraryMetaSet({ libraryId, ...patch }));
		if (result.code === 0) runInAction(() => this.libraryById.delete(libraryId));
		return result;
	}

	// the imports of a library in their new order: it is resolved anew, and what it then holds is kept
	async libraryImportSet(libraryId, importList, revisionBase) {
		const result = await this.write(() => this.api.libraryImportSet({ libraryId, importList, revisionBase }));
		runInAction(() => {
			if (result.code === 0) this.libraryById.set(libraryId, { state: 'ready', content: result.data });
			else this.libraryById.delete(libraryId);
		});
		return result;
	}

	repoDownload(repoId) { return this.download(() => this.api.repoUrl({ repoId })); }
	commitDownload(commitId) { return this.download(() => this.api.commitUrl({ commitId })); }

	commitViewSet(view) { this.commitView = view; }
}
