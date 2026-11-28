import { makeAutoObservable, observable, runInAction } from 'mobx';
import { CODE_NOT_ALLOWED, CODE_NOT_SIGNED_IN, codeApiCreate } from './CodeApi.js';

// The state of the console of one code service (doc/README.md#the-console): what the service is,
// whether the session is served, everything the account holds there (the overview), what was read
// of one place (the files of a folder of a commit, the entries of a parse, what a library holds),
// and what is open over it (a dialog, a menu). The components draw it and call it; nothing else
// talks to the service.
//
//   connect({ url, providerRef, authStore })   which service, with the session of which auth provider
//   load()                                     the status, then the overview; says why when not served
//   overview                                   { account, repoList, commitList, parseList, libraryList, actionList }
//   a write (repoAdd, commitExtract, …)        one request, then the overview read again
//
// Long work is an action of the service: a write that starts one answers at once, and the overview is
// asked again every POLL_INTERVAL_MS while an action is open, so a page shows it running and ending.

const POLL_INTERVAL_MS = 2000;
const CONSUMER = { kind: 'component', id: 'remote-code.console', label: 'Code service console' };

export const ACCESS_UNKNOWN = 'unknown';
export const ACCESS_SIGNED_OUT = 'signedOut';
export const ACCESS_REFUSED = 'refused';
export const ACCESS_OK = 'ok';
export const ACCESS_ERROR = 'error';

// the methods a component calls while it draws: they only read (a place read once is asked for
// after the draw, never during it)
const READ_METHOD_LIST = [
	'repoGet', 'commitGet', 'commitOfShaGet', 'parseGet', 'libraryGet', 'actionGet', 'parseListOfCommit', 'libraryListOfParse',
	'actionOpenOf', 'fileListGet', 'entryListGet', 'parseInfoGet', 'libraryContentGet', 'readLater', 'tableViewGet',
];
const READ_LOADING = { state: 'loading' };

export class CodeStore {
	api = null;
	authStore = null;
	providerRef = '';
	url = '';
	// what GET /status answered: { state: idle | loading | ready | error, data, message }
	service = { state: 'idle', data: null, message: '' };
	// whether the session is served: { state, code, reason, message }
	access = { state: ACCESS_UNKNOWN, code: 0, reason: '', message: '' };
	overview = null;
	isReading = false;
	// the last thing a write was told: shown until the next one
	note = { text: '', isError: false };
	fileListByKey = new Map();
	entryListByKey = new Map();
	parseInfoById = new Map();
	libraryById = new Map();
	dialog = null;
	menu = null;
	tableViewById = {};
	// what a commit shows at its top: its files, or its parses
	commitView = 'file';
	busyCount = 0;
	pollTimer = 0;
	isStarted = false;
	// the reads asked for during a draw, done after it
	readAskedSet = new Set();

	constructor() {
		// what a component reads while it draws is a plain method, not an action: a read inside an
		// action is not tracked, and the component would never be drawn again
		const readMethod = Object.fromEntries(READ_METHOD_LIST.map((name) => [name, false]));
		makeAutoObservable(this, {
			...readMethod,
			api: false, authStore: false, pollTimer: false, readAskedSet: false,
			overview: observable.ref, service: observable.ref, access: observable.ref, dialog: observable.ref, menu: observable.ref,
			fileListByKey: observable.shallow, entryListByKey: observable.shallow, parseInfoById: observable.shallow, libraryById: observable.shallow,
		}, { autoBind: true });
	}

	// ------------------------------------------------------------------ the service

	connect({ url, providerRef, authStore, clientInstanceIdGet }) {
		const urlNext = String(url ?? '');
		const refNext = String(providerRef ?? '');
		if (this.api && urlNext === this.url && refNext === this.providerRef) return;
		this.url = urlNext;
		this.providerRef = refNext;
		this.authStore = authStore ?? null;
		this.api = urlNext
			? codeApiCreate({
				url: urlNext,
				credentialGet: refNext && authStore ? () => authStore.credentialGet(refNext, { consumer: CONSUMER }) : undefined,
				clientInstanceIdGet,
			})
			: null;
		this.service = { state: 'idle', data: null, message: '' };
		this.access = { state: ACCESS_UNKNOWN, code: 0, reason: '', message: '' };
		this.overview = null;
		this.fileListByKey.clear();
		this.entryListByKey.clear();
		this.parseInfoById.clear();
		this.libraryById.clear();
	}

	start() {
		this.isStarted = true;
		this.pollEnsure();
	}

	stop() {
		this.isStarted = false;
		clearTimeout(this.pollTimer);
		this.pollTimer = 0;
	}

	get isAuthNeeded() {
		return (this.service.data?.auth?.kind ?? 'none') !== 'none';
	}

	get isServed() {
		return this.access.state === ACCESS_OK && this.overview !== null;
	}

	get actionOpenCount() {
		return this.overview?.actionOpenCount ?? 0;
	}

	// the status of the service, then what the account holds; why not, when it is not served
	async load() {
		if (!this.api) return;
		this.isReading = true;
		if (this.service.state !== 'ready') this.service = { ...this.service, state: 'loading' };
		const status = await this.api.statusGet();
		if (status.code !== 0) {
			runInAction(() => {
				this.service = { state: 'error', data: null, message: status.message };
				this.isReading = false;
			});
			return;
		}
		runInAction(() => {
			this.service = { state: 'ready', data: status.data, message: '' };
		});
		if (this.isAuthNeeded) {
			if (!this.providerRef || !this.authStore) {
				this.accessSet(ACCESS_ERROR, { message: 'the service asks for an account, and the object names no auth provider (metadata.remoteCode.authProvider)' });
				return;
			}
			if (this.authStore.sessionGet(this.providerRef).status !== 'signedIn') {
				this.accessSet(ACCESS_SIGNED_OUT, {});
				return;
			}
		}
		await this.overviewRead({ isFreshTried: false });
	}

	accessSet(state, { code = 0, reason = '', message = '' }) {
		this.access = { state, code, reason, message };
		if (state !== ACCESS_OK) this.overview = null;
		this.isReading = false;
	}

	async overviewRead({ isFreshTried = true } = {}) {
		if (!this.api) return;
		let result = await this.api.overviewGet();
		// refused for want of the role: a credential says the roles the account had when it was made,
		// so one made now is asked once before the page says "no role"
		if (result.code === CODE_NOT_ALLOWED && result.data?.reason === 'roleRequired' && !isFreshTried && this.providerRef && this.authStore) {
			await this.authStore.credentialGet(this.providerRef, { consumer: CONSUMER, isFresh: true });
			result = await this.api.overviewGet();
		}
		runInAction(() => {
			if (result.code === 0) {
				const openBefore = this.overview?.actionOpenCount ?? 0;
				this.overview = result.data;
				this.access = { state: ACCESS_OK, code: 0, reason: '', message: '' };
				// an action ended: what a place read of a library may be older than what it holds now
				if (openBefore > 0 && result.data.actionOpenCount < openBefore) this.libraryById.clear();
				// nothing is at work any more: "… is being fetched" is no longer true
				if (openBefore > 0 && result.data.actionOpenCount === 0 && !this.note.isError) this.note = { text: '', isError: false };
			} else if (result.code === CODE_NOT_SIGNED_IN && !result.data?.reason) {
				this.accessSet(ACCESS_SIGNED_OUT, {});
			} else if (result.code === CODE_NOT_SIGNED_IN || result.code === CODE_NOT_ALLOWED) {
				this.accessSet(ACCESS_REFUSED, { code: result.code, reason: String(result.data?.reason ?? ''), message: result.message });
			} else {
				this.accessSet(ACCESS_ERROR, { code: result.code, message: result.message });
			}
			this.isReading = false;
		});
		this.pollEnsure();
	}

	// asked again while an action is open
	pollEnsure() {
		clearTimeout(this.pollTimer);
		this.pollTimer = 0;
		if (!this.isStarted || this.actionOpenCount === 0) return;
		this.pollTimer = setTimeout(() => void this.overviewRead(), POLL_INTERVAL_MS);
	}

	// ---------------------------------------------------------------- what it holds

	get repoList() { return this.overview?.repoList ?? []; }
	get commitList() { return this.overview?.commitList ?? []; }
	get parseList() { return this.overview?.parseList ?? []; }
	get libraryList() { return this.overview?.libraryList ?? []; }
	get actionList() { return this.overview?.actionList ?? []; }

	repoGet(repoId) { return this.repoList.find((repo) => repo.repoId === repoId); }
	commitGet(commitId) { return this.commitList.find((commit) => commit.commitId === commitId); }
	commitOfShaGet(sha) { return this.commitList.find((commit) => commit.sha === sha); }
	parseGet(parseId) { return this.parseList.find((parse) => parse.parseId === parseId); }
	libraryGet(libraryId) { return this.libraryList.find((library) => library.libraryId === libraryId); }
	actionGet(actionId) { return this.actionList.find((action) => action.actionId === actionId); }
	parseListOfCommit(commitId) { return this.parseList.filter((parse) => parse.commitId === commitId); }
	libraryListOfParse(parseId) { return this.libraryList.filter((library) => library.importList.some((one) => one.parseId === parseId)); }

	// the action open on a thing, when one is: its row then says so
	actionOpenOf(kind, id) {
		return this.actionList.find((action) => (action.status === 'queued' || action.status === 'running') && action.target?.kind === kind && action.target?.id === id);
	}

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

	// a read a draw found missing: done once the draw is over, and once however many components asked
	readLater(token, run) {
		if (this.readAskedSet.has(token)) return;
		this.readAskedSet.add(token);
		queueMicrotask(() => {
			this.readAskedSet.delete(token);
			void run();
		});
	}

	async readInto(map, key, call, pick) {
		if (map.get(key)?.state === 'loading') return;
		// what was read before stays shown while it is read again
		map.set(key, { ...(map.get(key) ?? {}), state: 'loading' });
		const result = await call();
		runInAction(() => {
			map.set(key, result.code === 0 ? { state: 'ready', ...pick(result.data) } : { state: 'error', message: result.message });
		});
	}

	// ------------------------------------------------------------------------ writes

	noteSet(text, isError = false) {
		this.note = { text, isError };
	}

	// one write: its answer, with what it was refused for said; then the overview as it is now
	// isQuiet: whoever asked says the refusal itself (a dialog, beside its field)
	async write(call, { done = '', isQuiet = false } = {}) {
		this.busyCount += 1;
		this.noteSet('');
		const result = await call();
		runInAction(() => {
			this.busyCount -= 1;
			if (result.code !== 0 && !isQuiet) this.noteSet(result.message, true);
			else if (result.code === 0 && done) this.noteSet(done);
		});
		await this.overviewRead();
		return result;
	}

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
		if (result.code === 0) this.libraryById.delete(libraryId);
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

	// a zip of the service, saved by the browser
	async download(call) {
		const result = await this.write(call);
		if (result.code === 0 && result.data?.url && typeof window !== 'undefined') window.location.assign(result.data.url);
	}

	repoDownload(repoId) { return this.download(() => this.api.repoUrl({ repoId })); }
	commitDownload(commitId) { return this.download(() => this.api.commitUrl({ commitId })); }

	// ------------------------------------------------------------------- over the page

	dialogOpen(dialog) { this.dialog = dialog; }
	dialogClose() { this.dialog = null; }
	menuOpen(menu) { this.menu = menu; }
	menuClose() { this.menu = null; }

	commitViewSet(view) { this.commitView = view; }

	tableViewGet(tableId) {
		return this.tableViewById[tableId] ?? { widthById: {}, order: [] };
	}

	tableWidthSet(tableId, widthById) {
		this.tableViewById = { ...this.tableViewById, [tableId]: { ...this.tableViewGet(tableId), widthById } };
	}

	tableOrderSet(tableId, order) {
		this.tableViewById = { ...this.tableViewById, [tableId]: { ...this.tableViewGet(tableId), order } };
	}
}
