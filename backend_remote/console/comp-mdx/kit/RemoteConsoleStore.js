import { action, computed, makeObservable, observable, override, runInAction } from 'mobx';
import { CODE_NOT_ALLOWED, CODE_NOT_SIGNED_IN } from './RemoteApi.js';
import { keyReasonGet } from './remote-format.js';

// The state every console of the remote backend keeps, whatever its service (../../doc/README.md):
// what the service is, whether the session is served, everything the account holds there (the
// overview), what was read of one place, what the last write was told, and what is open over the
// console (a dialog, a menu). The store of one console is a class below this one that adds what its
// service holds (CodeStore, VaultStore); the components draw it and call it, and nothing else talks
// to the service.
//
//   new Store({ consumer, apiCreate, metadataKey })
//     consumer     who asks the auth layer for a credential: { kind, id, label }
//     apiCreate    ({ url, credentialGet, clientInstanceIdGet, levelRefusalTake }) -> the client of the contract: every
//                  route as a call, with statusGet() and overviewGet()
//     metadataKey  where the entry of the object names its service (metadata.{key}), for a message
//   connect({ url, providerRef, authStore, authMissingText })
//                                              which service, with the session of which auth provider;
//                                              authMissingText: what is said when the service asks for
//                                              an account and no provider is named, by a console whose
//                                              service is not named by its object
//   load()                                     the status, then the overview; says why when not served
//   overview                                   what GET /overview answered
//   write(call, { done, isQuiet })             one request, then the overview read again
//   keyListGet() keyCreate() keyRevoke()       the keys of the account at a service that gives keys
//                                              (its api spreads KEY_ROUTE_BY_NAME of RemoteApi.js)
//
// Long work is an action of the service: a write that starts one answers at once, and the overview is
// asked again every POLL_INTERVAL_MS while an action is open, so a page shows it running and ending.
//
// What a class below adds:
//   resourceClear()                 what it read of places, forgotten (another service, another account)
//   overviewApply(data, before)     a new overview arrived (drop what an ended action made stale)
//   actionResultPlaceGet(action)    the place of what an action made ('' : none), for its log
//   get isPollNeeded()              what else keeps the overview asked again (work that is no action)

const POLL_INTERVAL_MS = 2000;

export const ACCESS_UNKNOWN = 'unknown';
export const ACCESS_SIGNED_OUT = 'signedOut';
export const ACCESS_REFUSED = 'refused';
export const ACCESS_OK = 'ok';
export const ACCESS_ERROR = 'error';

export const READ_LOADING = { state: 'loading' };

// MobX's makeAutoObservable takes no class with a superclass. Each class of a chain says what it
// declares itself, in its constructor, base first: storeObservableMake(this, TheClass, annotation)
// builds that list as makeAutoObservable would (a field observable, a getter computed, a method an
// action bound to the store), with what `annotation` says otherwise:
//   false            left as it is: what is no state (a timer), and a method a component calls
//                    while it draws (a read inside an action is not tracked, and the component
//                    would never be drawn again)
//   observable.ref…  another annotation of mobx
const KEY_DONE = Symbol('storeObservableKeyDone');

export function storeObservableMake(store, Class, annotation = {}) {
	// what the classes above said of each member: true annotated, false left as it is
	if (!store[KEY_DONE]) Object.defineProperty(store, KEY_DONE, { value: new Map(), enumerable: false });
	const doneMap = store[KEY_DONE];
	const result = {};
	// the fields the instance has got since the class above was annotated
	for (const key of Object.keys(store)) {
		if (doneMap.has(key)) continue;
		doneMap.set(key, annotation[key] !== false);
		if (annotation[key] !== false) result[key] = annotation[key] ?? observable;
	}
	for (const [key, descriptor] of Object.entries(Object.getOwnPropertyDescriptors(Class.prototype))) {
		if (key === 'constructor') continue;
		if (doneMap.has(key)) {
			// a member a class above declared, defined again here: mobx is told so, unless it was left as it is
			if (doneMap.get(key)) result[key] = override;
			continue;
		}
		doneMap.set(key, annotation[key] !== false);
		if (annotation[key] === false) continue;
		if (descriptor.get) result[key] = annotation[key] ?? computed;
		else if (typeof descriptor.value === 'function') result[key] = annotation[key] ?? action.bound;
	}
	makeObservable(store, result);
}

// the methods a component calls while it draws: they only read
const READ_METHOD_LIST = ['actionGet', 'actionOpenOf', 'readLater', 'tableViewGet', 'actionResultPlaceGet', 'actionLabelGet', 'stampRead', 'keyListGet', 'keyReasonGet'];

export class RemoteConsoleStore {
	option = { consumer: null, apiCreate: null, metadataKey: '', actionLabelByKind: {} };
	api = null;
	authStore = null;
	providerRef = '';
	url = '';
	authMissingText = '';
	// what GET /status answered: { state: idle | loading | ready | error, data, message }
	service = { state: 'idle', data: null, message: '' };
	// whether the session is served: { state, code, reason, message }
	access = { state: ACCESS_UNKNOWN, code: 0, reason: '', message: '' };
	overview = null;
	isReading = false;
	// the last thing a write was told: shown until the next one
	note = { text: '', isError: false };
	dialog = null;
	menu = null;
	tableViewById = {};
	busyCount = 0;
	pollTimer = 0;
	isStarted = false;
	// the reads asked for during a draw, done after it
	readAskedSet = new Set();
	// the actions this console saw open, or started: when one has ended, the note line says so
	actionWatchSet = new Set();
	// GET /key/list of a service that gives keys: { state, keyList, permissionList, isKeyDoorOn, message }
	keyRead = null;

	constructor(option) {
		this.option = { ...this.option, ...option };
		storeObservableMake(this, RemoteConsoleStore, {
			...Object.fromEntries(READ_METHOD_LIST.map((name) => [name, false])),
			option: false, api: false, authStore: false, authMissingText: false, pollTimer: false, readAskedSet: false, actionWatchSet: false,
			overview: observable.ref, service: observable.ref, access: observable.ref, dialog: observable.ref, menu: observable.ref, keyRead: observable.ref,
		});
	}

	// ------------------------------------------------------------------ the service

	connect({ url, providerRef, authStore, clientInstanceIdGet, authMissingText = '' }) {
		const urlNext = String(url ?? '');
		const refNext = String(providerRef ?? '');
		this.authMissingText = String(authMissingText ?? '');
		if (this.api && urlNext === this.url && refNext === this.providerRef) return;
		this.url = urlNext;
		this.providerRef = refNext;
		this.authStore = authStore ?? null;
		this.api = urlNext
			? this.option.apiCreate({
				url: urlNext,
				credentialGet: refNext && authStore ? () => authStore.credentialGet(refNext, { consumer: this.option.consumer }) : undefined,
				clientInstanceIdGet,
				// what a service asks of the session beyond who it is (a second code, a way it began): the
				// auth layer asks the person, and the request is sent again once it is passed
				levelRefusalTake: refNext && authStore?.levelRefusalTake ? (result) => authStore.levelRefusalTake(refNext, result) : undefined,
			})
			: null;
		this.service = { state: 'idle', data: null, message: '' };
		this.access = { state: ACCESS_UNKNOWN, code: 0, reason: '', message: '' };
		this.overview = null;
		this.keyRead = null;
		this.resourceClear();
	}

	// what a class below read of places: forgotten when the console turns to another service
	resourceClear() {}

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

	get actionList() {
		return this.overview?.actionList ?? [];
	}

	// whether the overview is asked again by itself: while an action is open. a class below says
	// what else of its service is at work without an action (a build a builder has not ended)
	get isPollNeeded() {
		return this.actionOpenCount > 0;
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
				this.accessSet(ACCESS_ERROR, { message: this.authMissingText || `the service asks for an account, and the object names no auth provider (metadata.${this.option.metadataKey}.authProvider)` });
				return;
			}
			if (this.authStore.sessionGet(this.providerRef).status !== 'signedIn') {
				this.accessSet(ACCESS_SIGNED_OUT, {});
				return;
			}
		}
		await this.overviewRead({ isFreshTried: false });
	}

	// data: what a refusal said beside its reason (what a level refusal asks of the session)
	accessSet(state, { code = 0, reason = '', message = '', data = null }) {
		this.access = { state, code, reason, message, data };
		if (state !== ACCESS_OK) this.overview = null;
		this.isReading = false;
	}

	async overviewRead({ isFreshTried = true } = {}) {
		if (!this.api) return;
		let result = await this.api.overviewGet();
		// refused for want of the role: a credential says the roles the account had when it was made,
		// so one made now is asked once before the page says "no role"
		if (result.code === CODE_NOT_ALLOWED && result.data?.reason === 'roleRequired' && !isFreshTried && this.providerRef && this.authStore) {
			await this.authStore.credentialGet(this.providerRef, { consumer: this.option.consumer, isFresh: true });
			result = await this.api.overviewGet();
		}
		runInAction(() => {
			if (result.code === 0) {
				const before = this.overview;
				const openBefore = before?.actionOpenCount ?? 0;
				this.overview = result.data;
				this.access = { state: ACCESS_OK, code: 0, reason: '', message: '' };
				this.overviewApply(result.data, before);
				const isEndedSeen = this.actionEndedSay(result.data.actionList ?? []);
				// nothing is at work any more: "… is being fetched" is no longer true
				if ((openBefore > 0 || isEndedSeen) && result.data.actionOpenCount === 0 && !this.note.isError) this.note = { text: '', isError: false };
			} else if (result.code === CODE_NOT_SIGNED_IN && !result.data?.reason) {
				this.accessSet(ACCESS_SIGNED_OUT, {});
			} else if (result.code === CODE_NOT_SIGNED_IN || result.code === CODE_NOT_ALLOWED) {
				this.accessSet(ACCESS_REFUSED, { code: result.code, reason: String(result.data?.reason ?? ''), message: result.message, data: result.data ?? null });
			} else {
				this.accessSet(ACCESS_ERROR, { code: result.code, message: result.message });
			}
			this.isReading = false;
		});
		this.pollEnsure();
	}

	// a new overview arrived: a class below drops what it read that an ended action made stale
	overviewApply(_data, _before) {}

	// the actions this console watched (it saw them open, or started them) that have ended: one
	// that failed is said on the note line, with why. true when one ended, whichever way
	actionEndedSay(actionList) {
		let isEndedSeen = false;
		for (const one of actionList) {
			const isOpen = one.status === 'queued' || one.status === 'running';
			if (isOpen) this.actionWatchSet.add(one.actionId);
			else if (this.actionWatchSet.delete(one.actionId)) {
				isEndedSeen = true;
				if (one.status === 'failed') this.note = { text: `${this.actionLabelGet(one.kind)}${one.label ? ` (${one.label})` : ''} failed: ${one.message}`, isError: true };
			}
		}
		return isEndedSeen;
	}

	// asked again while an action is open (isPollNeeded)
	pollEnsure() {
		clearTimeout(this.pollTimer);
		this.pollTimer = 0;
		if (!this.isStarted || !this.isPollNeeded) return;
		this.pollTimer = setTimeout(() => void this.overviewRead(), POLL_INTERVAL_MS);
	}

	// ---------------------------------------------------------------------- actions

	actionGet(actionId) { return this.actionList.find((one) => one.actionId === actionId); }

	// the action open on a thing, when one is: its row then says so
	actionOpenOf(kind, id) {
		return this.actionList.find((one) => (one.status === 'queued' || one.status === 'running') && one.target?.kind === kind && one.target?.id === id);
	}

	actionLabelGet(kind) { return this.option.actionLabelByKind[kind] ?? kind; }

	// the place of what an action made, for "Open what it made" of its log ('' : none)
	actionResultPlaceGet(_action) { return ''; }

	// ------------------------------------------------------- read per place, once

	// a read a draw found missing: done once the draw is over, and once however many components asked
	readLater(token, run) {
		if (this.readAskedSet.has(token)) return;
		this.readAskedSet.add(token);
		queueMicrotask(() => {
			this.readAskedSet.delete(token);
			void run();
		});
	}

	// one read kept in a map of the store by its key: { state: loading | ready | error, …pick(data) }
	async readInto(map, key, call, pick) {
		if (map.get(key)?.state === 'loading') return;
		// what was read before stays shown while it is read again
		map.set(key, { ...(map.get(key) ?? {}), state: 'loading' });
		const result = await call();
		runInAction(() => {
			map.set(key, result.code === 0 ? { state: 'ready', ...pick(result.data) } : { state: 'error', message: result.message });
		});
	}

	// one read kept by its key with the stamp of its thing when it was asked: asked again once the
	// overview says another stamp (the thing is another one now), what was read before shown meanwhile
	stampRead(name, map, key, stamp, call, pick) {
		const read = map.get(key);
		if (!read || (read.state !== 'loading' && read.stamp !== stamp)) {
			this.readLater(`${name}|${key}|${stamp}`, async () => {
				if (map.get(key)?.state === 'loading') return;
				runInAction(() => map.set(key, { ...(map.get(key) ?? {}), state: 'loading', stamp }));
				const result = await call();
				runInAction(() => map.set(key, result.code === 0 ? { state: 'ready', stamp, ...pick(result.data) } : { state: 'error', stamp, code: result.code, message: result.message }));
			});
		}
		return read ?? READ_LOADING;
	}

	// ------------------------------------------------------------------------- keys
	//
	// a key lets a program ask some routes of the service as the account, without a session
	// (../../../key/doc/README.md). Its token is answered once, when it is made: it is handed to the
	// dialog that shows it, and kept nowhere else

	// the keys of the account: read once, and again after a key is made or revoked
	keyListGet() {
		if (!this.keyRead) this.readLater('keyList', () => this.keyListRead());
		return this.keyRead ?? READ_LOADING;
	}

	async keyListRead() {
		if (!this.api?.keyList || this.keyRead?.state === 'loading') return;
		this.keyRead = { ...(this.keyRead ?? {}), state: 'loading' };
		const result = await this.api.keyList({});
		runInAction(() => {
			this.keyRead = result.code === 0
				? { state: 'ready', keyList: result.data.keyList ?? [], permissionList: result.data.permissionList ?? [], isKeyDoorOn: Boolean(result.data.isKeyDoorOn) }
				: { ...(this.keyRead ?? {}), state: 'error', message: result.message };
		});
	}

	// why no key is made now, in words ('' : one is): the service gives none, or its key door is closed
	keyReasonGet() {
		return keyReasonGet(this.service.data?.key);
	}

	// { name?, grantList, expireDay? } -> { key, token }; the dialog that asked says a refusal
	async keyCreate(args) {
		const result = await this.write(() => this.api.keyCreate(args), { isQuiet: true });
		if (result.code === 0) await this.keyListRead();
		return result;
	}

	async keyRevoke(key) {
		const result = await this.write(() => this.api.keyRevoke({ keyId: key.keyId }), { isQuiet: true, done: `${key.name} is revoked: its token is refused from now on.` });
		if (result.code === 0) await this.keyListRead();
		return result;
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
			// an action it started is watched from now: it may have ended before the overview is read
			if (result.code === 0 && result.data?.action?.actionId) this.actionWatchSet.add(result.data.action.actionId);
		});
		await this.overviewRead();
		return result;
	}

	// what the service answered an address for (a zip, a file), saved by the browser
	async download(call) {
		const result = await this.write(call);
		if (result.code === 0 && result.data?.url && typeof window !== 'undefined') window.location.assign(result.data.url);
		return result;
	}

	// ------------------------------------------------------------------- over the page

	dialogOpen(dialog) { this.dialog = dialog; }
	dialogClose() { this.dialog = null; }
	menuOpen(menu) { this.menu = menu; }
	menuClose() { this.menu = null; }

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
