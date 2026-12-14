import { makeAutoObservable, observable, runInAction } from 'mobx';
import { aiWord as w } from '../word/ai-word.js';

// A page's connection to a service that asks a model for it: the instance of the service the
// account holds (made when it holds none), the harness the service brings as a library of its
// module, the models it lists, the one chosen, and a key of the person's own.
//
// The store knows no service by name: the host says which template, and which library of its
// module is the harness. A harness, whoever brings it, is made and used the same way:
//
//   library.create({ service, docPage, secretGet }) -> harness
//     service     { call(api, params, option), stream(api, params, option), libraryLoad(id) }: the
//                 instance, as the service layer of the page hands it
//     docPage     what the page names itself with at the service ('' for none)
//     secretGet   () -> { apiKey } | undefined: read whenever a model is asked
//   harness.modelList()            -> { code, message, data: { data: [{ id, label, note, provider, keyMode, isDefault, contextWindow? }],
//                                  providerList?: [{ name, label, type, keyMode, apiList }] } }: the providers
//                                  with the apis each declares of its own
//   harness.providerApiCall(provider, api, params, { keyChoice })   optional: an api a provider declares of
//                                  its own, in that provider's words (../../doc/README.md#what-one-provider-does-of-its-own)
//   harness.sessionCreate(option)  -> an AgentSession (../agent/AgentSession.js); handed keyChoiceGet
//   harness.keys                   optional: { list(), add({ label, provider, apiKey, isDefault }),
//                                  update(keyId, patch), remove(keyId) }: the keys the account keeps
//                                  at the service and the key groups opened to it
//   harness.conversations          optional: the keeper of the conversations the service keeps for
//                                  the account (../conversation/conversation-keeper.js)
//
// The key. A model whose keyMode is "caller" is asked with a key, and where it comes from is the
// KEY CHOICE of the page (keyChoice), for the tab (its session storage):
//   browser          a key of the person's own held by this browser, typed or pasted here: sent with
//                    each call that asks a model, and kept by no server. It is kept where the person
//                    says (keyKeep): "tab", for as long as this tab is open (the session storage), or
//                    "browser", until it is forgotten (its local storage). No store of the page, no
//                    document and no log holds it
//   own:{keyId}      a key the account keeps at the service (harness.keys)
//   group:{groupId}  a key of a key group opened to the account
//   default          the account's default key at the service for the provider of the model, else
//                    the first group opened to it for that provider (the service decides, the page
//                    says what it will be)
// A harness that brings no keys knows only the key of the browser.
//
// A HARNESS THAT NEEDS NO SERVICE. A page without a backend asks a model itself, with the key of
// the browser (../direct/claude-direct-harness.js). It hands the store the function that makes its
// harness (harnessCreate) in place of a service: nothing is reached, no instance is held, and the
// rest is the same, with the key of the browser as the only key there is.
//
//   new AgentServiceStore({ serviceStore, templateName, libraryId?, docPage?, storageKey?, storage? })
//   new AgentServiceStore({ harnessCreate, docPage?, storageKey?, storage? })
//     serviceStore   the service layer of the page (its instanceOfTemplateEnsure, handleGet)
//     harnessCreate  ({ docPage, secretGet }) -> harness: a harness made here, of no service
//     storageKey     what the key and the model chosen are kept under in the browser
//     storage        { tab, browser }: two storages (getItem, setItem, removeItem); the browser's own when absent

export const AGENT_SERVICE_STATUS_IDLE = 'idle';
export const AGENT_SERVICE_STATUS_CONNECTING = 'connecting';
export const AGENT_SERVICE_STATUS_READY = 'ready';
// the page reaches no such service: none is declared, its backend is down, the account is not signed in
export const AGENT_SERVICE_STATUS_UNAVAILABLE = 'unavailable';
export const AGENT_SERVICE_STATUS_ERROR = 'error';

export const AGENT_KEY_KEEP_TAB = 'tab';
export const AGENT_KEY_KEEP_BROWSER = 'browser';
export const AGENT_KEY_MODE_CALLER = 'caller';

export const AGENT_KEY_CHOICE_DEFAULT = 'default';
export const AGENT_KEY_CHOICE_BROWSER = 'browser';
const KEY_CHOICE_OWN = 'own:';
const KEY_CHOICE_GROUP = 'group:';
// where the key of a call comes from, as the service reads it (llm_contract.md#keys)
const KEY_SOURCE_CALL = 'call';
const KEY_SOURCE_OWN = 'own';
const KEY_SOURCE_GROUP = 'group';
const KEY_SOURCE_DEFAULT = 'default';
export const AGENT_KEY_SOURCE_NONE = 'none';

export function agentKeyChoiceOwn(keyId) {
	return `${KEY_CHOICE_OWN}${keyId}`;
}

export function agentKeyChoiceGroup(groupId) {
	return `${KEY_CHOICE_GROUP}${groupId}`;
}

// a choice as its parts: { kind: default | browser | own | group, id }
export function agentKeyChoiceRead(choice) {
	const text = String(choice ?? '');
	if (text.startsWith(KEY_CHOICE_OWN)) return { kind: KEY_SOURCE_OWN, id: text.slice(KEY_CHOICE_OWN.length) };
	if (text.startsWith(KEY_CHOICE_GROUP)) return { kind: KEY_SOURCE_GROUP, id: text.slice(KEY_CHOICE_GROUP.length) };
	if (text === AGENT_KEY_CHOICE_BROWSER) return { kind: AGENT_KEY_CHOICE_BROWSER, id: '' };
	return { kind: AGENT_KEY_CHOICE_DEFAULT, id: '' };
}

// the keys of the account for a provider, and the groups opened to it that cover the provider
export function agentKeyOwnListOf(keyList, provider) {
	return (keyList ?? []).filter((key) => key && key.provider === provider);
}

export function agentKeyGroupListOf(groupList, provider) {
	return (groupList ?? []).filter((group) => group && (group.providerList ?? []).includes(provider));
}

// what a choice gives for a provider -> { source: browser | own | group | none, key?, group?, isDefault }
//   isDefault: the choice is the default, and this is what it resolves to
export function agentKeyChoiceResolve({ choice, provider, apiKey = '', keyList = [], groupList = [] }) {
	const { kind, id } = agentKeyChoiceRead(choice);
	const none = { source: AGENT_KEY_SOURCE_NONE, isDefault: kind === AGENT_KEY_CHOICE_DEFAULT };
	if (kind === AGENT_KEY_CHOICE_BROWSER) return apiKey ? { source: AGENT_KEY_CHOICE_BROWSER, isDefault: false } : none;
	if (kind === KEY_SOURCE_OWN) {
		const key = (keyList ?? []).find((one) => one.keyId === id);
		return key && key.provider === provider ? { source: KEY_SOURCE_OWN, key, isDefault: false } : none;
	}
	if (kind === KEY_SOURCE_GROUP) {
		const group = agentKeyGroupListOf(groupList, provider).find((one) => one.groupId === id);
		return group ? { source: KEY_SOURCE_GROUP, group, isDefault: false } : none;
	}
	const key = agentKeyOwnListOf(keyList, provider).find((one) => one.isDefault);
	if (key) return { source: KEY_SOURCE_OWN, key, isDefault: true };
	const group = agentKeyGroupListOf(groupList, provider)[0];
	if (group) return { source: KEY_SOURCE_GROUP, group, isDefault: true };
	return none;
}

const CODE_NOT_FOUND = -3;
const CODE_BACKEND_DOWN = -5;

function storageDefaultGet() {
	const pick = (name) => {
		try {
			return typeof globalThis[name]?.getItem === 'function' ? globalThis[name] : undefined;
		} catch {
			// a page that may not read its storage keeps nothing
			return undefined;
		}
	};
	return { tab: pick('sessionStorage'), browser: pick('localStorage') };
}

function storageRead(storage, key) {
	try {
		return storage?.getItem(key) ?? '';
	} catch {
		return '';
	}
}

function storageWrite(storage, key, value) {
	try {
		if (value) storage?.setItem(key, value);
		else storage?.removeItem(key);
	} catch {
		// a storage that is full or closed: the value lives as long as the page
	}
}

// a key as it is shown once it is typed: its first and last letters, never the whole
export function agentKeyHintGet(apiKey) {
	const text = String(apiKey ?? '');
	if (!text) return '';
	return text.length <= 12 ? '•'.repeat(text.length) : `${text.slice(0, 7)}…${text.slice(-4)}`;
}

export class AgentServiceStore {
	status = AGENT_SERVICE_STATUS_IDLE;
	message = '';
	harness = null;
	instance = null;
	modelList = [];
	// the providers of the models, each with the apis it declares of its own (where the harness says them)
	providerList = [];
	model = '';
	apiKey = '';
	keyKeep = AGENT_KEY_KEEP_TAB;
	// where the key of a call comes from (the top of this file), for this tab
	keyChoice = AGENT_KEY_CHOICE_DEFAULT;
	// what the account keeps at the service, and the groups opened to it (harness.keys.list):
	// status idle | loading | ready | error
	keyListStatus = 'idle';
	keyListMessage = '';
	keyList = [];
	keyGroupList = [];
	keyProviderList = [];

	constructor({ serviceStore, templateName, libraryId = 'harness', harnessCreate, docPage = '', storageKey = 'ai-utils.agent', storage } = {}) {
		this.serviceStore = serviceStore;
		this.harnessCreate = typeof harnessCreate === 'function' ? harnessCreate : null;
		this.templateName = templateName;
		this.libraryId = libraryId;
		this.docPage = docPage;
		this.storageKey = storageKey;
		this.storage = storage ?? storageDefaultGet();
		this.connectPromise = null;
		// what was kept: a key of the browser before one of the tab
		const keyBrowser = storageRead(this.storage.browser, this.keyOf('key'));
		const keyTab = storageRead(this.storage.tab, this.keyOf('key'));
		this.apiKey = keyBrowser || keyTab;
		this.keyKeep = keyBrowser ? AGENT_KEY_KEEP_BROWSER : AGENT_KEY_KEEP_TAB;
		this.model = storageRead(this.storage.browser, this.keyOf('model'));
		// the choice of this tab; else the key of the browser where one is held (what a page did before
		// keys were kept at the service); else the default
		const choiceTab = storageRead(this.storage.tab, this.keyOf('keyChoice'));
		this.keyChoice = choiceTab || (this.apiKey ? AGENT_KEY_CHOICE_BROWSER : AGENT_KEY_CHOICE_DEFAULT);
		makeAutoObservable(this, {
			serviceStore: false, templateName: false, libraryId: false, harnessCreate: false, docPage: false, storageKey: false, storage: false, connectPromise: false,
			harness: observable.ref, instance: observable.ref, modelList: observable.ref, providerList: observable.ref, keyList: observable.ref, keyGroupList: observable.ref, keyProviderList: observable.ref,
			secretGet: false, modelGet: false, keyChoiceGet: false,
		}, { autoBind: true });
	}

	keyOf(name) {
		return `${this.storageKey}.${name}`;
	}

	// ---------------------------------------------------------------- the service

	// the instance held (made when there is none), the harness loaded, the models listed. asked
	// once; asked again after it failed
	connect() {
		if (this.status === AGENT_SERVICE_STATUS_READY) return Promise.resolve({ code: 0, message: '' });
		if (!this.connectPromise) {
			this.connectPromise = this.connectRun().finally(() => { this.connectPromise = null; });
		}
		return this.connectPromise;
	}

	failed(result, isUnavailable) {
		runInAction(() => {
			this.status = isUnavailable ? AGENT_SERVICE_STATUS_UNAVAILABLE : AGENT_SERVICE_STATUS_ERROR;
			this.message = result?.message || w('the service did not answer');
		});
		return { code: result?.code ?? -1, message: this.message };
	}

	// the models a harness lists taken, and the store ready
	harnessTake(harness, modelList, instance = null, providerList = []) {
		this.instance = instance;
		this.harness = harness;
		this.modelList = modelList ?? [];
		this.providerList = Array.isArray(providerList) ? providerList : [];
		// the model chosen before, while it is still listed; else the one given by default
		if (!this.modelList.some((one) => one.id === this.model)) this.model = (this.modelList.find((one) => one.isDefault) ?? this.modelList[0])?.id ?? '';
		this.status = AGENT_SERVICE_STATUS_READY;
		this.message = '';
	}

	async connectRun() {
		// a harness of no service: made here, and ready once it listed its models
		if (this.harnessCreate) {
			runInAction(() => { this.status = AGENT_SERVICE_STATUS_CONNECTING; this.message = ''; });
			let harness;
			let listed;
			try {
				harness = this.harnessCreate({ docPage: this.docPage, secretGet: this.secretGet });
				listed = await harness.modelList();
			} catch (error) {
				listed = { code: -1, message: String(error?.message ?? error) };
			}
			if (listed?.code !== 0) return this.failed(listed, false);
			runInAction(() => this.harnessTake(harness, listed.data?.data, null, listed.data?.providerList));
			return { code: 0, message: '' };
		}
		const serviceStore = this.serviceStore;
		if (!serviceStore || typeof serviceStore.handleGet !== 'function') return this.failed({ code: -1, message: w('this page has no service layer') }, true);
		runInAction(() => { this.status = AGENT_SERVICE_STATUS_CONNECTING; this.message = ''; });
		const target = { templateName: this.templateName };
		const ensured = await serviceStore.instanceOfTemplateEnsure(this.templateName);
		// no backend that has the service, or one that is not reached: not a failure of the service
		if (ensured.code !== 0) return this.failed(ensured, ensured.code === CODE_NOT_FOUND || ensured.code === CODE_BACKEND_DOWN || ensured.code === -1);
		const handle = serviceStore.handleGet(target);
		const loaded = await handle.libraryLoad(this.libraryId);
		if (loaded.code !== 0) return this.failed(loaded, false);
		if (typeof loaded.data?.create !== 'function') return this.failed({ code: -1, message: w('the library {library} of the service {service} is no harness: it has no create', { library: this.libraryId, service: this.templateName }) }, false);
		const harness = loaded.data.create({ service: handle, docPage: this.docPage, secretGet: this.secretGet });
		const listed = await harness.modelList();
		if (listed.code !== 0) return this.failed(listed, false);
		runInAction(() => this.harnessTake(harness, listed.data?.data, ensured.data ?? null, listed.data?.providerList));
		// what the account keeps at the service: a list that is not read is said where keys are, and
		// keeps nothing else from working
		if (this.isKeyListOffered) await this.keyListLoad();
		return { code: 0, message: '' };
	}

	// ------------------------------------------------------------------ the model

	get modelSelected() {
		return this.modelList.find((one) => one.id === this.model);
	}

	// the provider of the model chosen, as the harness lists it ({ name, label, type, keyMode, apiList }), or null
	get providerSelected() {
		const name = this.modelSelected?.provider;
		return name ? this.providerList.find((one) => one.name === name) ?? null : null;
	}

	// an api a provider declares of its own (its apiList), asked with the key chosen here, as a chat of
	// that provider is -> { code, message, data }
	async providerApiCall(provider, api, params = {}) {
		const harness = this.harness;
		if (!harness || typeof harness.providerApiCall !== 'function') return { code: -1, message: w('this service asks no api of a provider'), data: null };
		try {
			return await harness.providerApiCall(provider, api, params, { keyChoice: this.keyChoiceGet() });
		} catch (error) {
			return { code: -1, message: String(error?.message ?? error), data: null };
		}
	}

	modelSet(id) {
		this.model = id;
		storageWrite(this.storage.browser, this.keyOf('model'), id);
	}

	// what the dialog of the keys says of where a key of the browser goes, where the harness says ('': the usual words)
	get keyNote() {
		return typeof this.harness?.keyNote === 'string' ? this.harness.keyNote : '';
	}

	// what a session reads when it asks (handed to the harness as modelGet)
	modelGet = () => this.model;

	// -------------------------------------------------------------------- the key

	get isKeyNeeded() {
		return this.modelSelected?.keyMode === AGENT_KEY_MODE_CALLER;
	}

	get keyHint() {
		return agentKeyHintGet(this.apiKey);
	}

	// whether the harness brings the keys kept at the service and the groups (else the key of the browser alone)
	get isKeyListOffered() {
		return Boolean(this.harness && this.harness.keys && typeof this.harness.keys.list === 'function');
	}

	// the choice as it acts: a harness without keys knows the key of the browser alone
	get keyChoiceEffective() {
		return this.isKeyListOffered ? this.keyChoice : AGENT_KEY_CHOICE_BROWSER;
	}

	// what the choice gives for the provider of the model chosen
	get keyResolved() {
		return agentKeyChoiceResolve({
			choice: this.keyChoiceEffective, provider: this.modelSelected?.provider ?? '', apiKey: this.apiKey,
			keyList: this.keyList, groupList: this.keyGroupList,
		});
	}

	keyChoiceSet(choice) {
		const { kind, id } = agentKeyChoiceRead(choice);
		this.keyChoice = kind === KEY_SOURCE_OWN ? agentKeyChoiceOwn(id) : kind === KEY_SOURCE_GROUP ? agentKeyChoiceGroup(id) : kind;
		storageWrite(this.storage.tab, this.keyOf('keyChoice'), this.keyChoice);
	}

	// where the key of a call comes from, as the service reads it (handed to the harness as
	// keyChoiceGet): undefined where the harness brings no keys
	keyChoiceGet = () => {
		if (!this.isKeyListOffered) return undefined;
		const { kind, id } = agentKeyChoiceRead(this.keyChoice);
		if (kind === AGENT_KEY_CHOICE_BROWSER) return { source: KEY_SOURCE_CALL };
		if (kind === KEY_SOURCE_OWN) return { source: KEY_SOURCE_OWN, keyId: id };
		if (kind === KEY_SOURCE_GROUP) return { source: KEY_SOURCE_GROUP, groupId: id };
		return { source: KEY_SOURCE_DEFAULT };
	};

	// what a call carries beside its parameters, kept nowhere by whoever answers it: the key of the
	// browser, while it is the one chosen
	secretGet = () => (this.apiKey && this.keyChoiceEffective === AGENT_KEY_CHOICE_BROWSER ? { apiKey: this.apiKey } : undefined);

	// ------------------------------------------------------- the keys kept at the service

	async keyListLoad() {
		const keys = this.harness?.keys;
		if (!keys) return { code: -1, message: w('the service keeps no keys') };
		runInAction(() => { this.keyListStatus = 'loading'; this.keyListMessage = ''; });
		let result;
		try {
			result = await keys.list();
		} catch (error) {
			result = { code: -1, message: String(error?.message ?? error) };
		}
		runInAction(() => {
			if (result?.code === 0) {
				this.keyList = result.data?.keyList ?? [];
				this.keyGroupList = result.data?.groupList ?? [];
				this.keyProviderList = result.data?.providerList ?? [];
				this.keyListStatus = 'ready';
				this.keyListMessage = '';
			} else {
				this.keyListStatus = 'error';
				this.keyListMessage = result?.message || w('the keys were not read');
			}
		});
		return result ?? { code: -1, message: w('the keys were not read') };
	}

	// a change of the keys kept at the service, then the list read again -> what the change answered
	async keyChange(run) {
		const keys = this.harness?.keys;
		if (!keys) return { code: -1, message: w('the service keeps no keys') };
		let result;
		try {
			result = await run(keys);
		} catch (error) {
			result = { code: -1, message: String(error?.message ?? error) };
		}
		if (result?.code === 0) await this.keyListLoad();
		return result ?? { code: -1, message: w('the service did not answer') };
	}

	// a key kept at the service: what was typed goes as the secret of the call, and is kept by no store here
	async keyAdd({ label, provider, apiKey, isDefault = false }) {
		const result = await this.keyChange((keys) => keys.add({ label: String(label ?? '').trim(), provider, apiKey: String(apiKey ?? '').trim(), isDefault: isDefault === true }));
		return result;
	}

	keyUpdate(keyId, patch) {
		return this.keyChange((keys) => keys.update(keyId, patch));
	}

	keyDefaultSet(keyId) {
		return this.keyUpdate(keyId, { isDefault: true });
	}

	// a key removed; a tab that had chosen it goes back to the default
	async keyRemove(keyId) {
		const result = await this.keyChange((keys) => keys.remove(keyId));
		if (result.code === 0 && this.keyChoice === agentKeyChoiceOwn(keyId)) this.keyChoiceSet(AGENT_KEY_CHOICE_DEFAULT);
		return result;
	}

	keyWrite() {
		const key = this.keyOf('key');
		storageWrite(this.storage.tab, key, this.keyKeep === AGENT_KEY_KEEP_TAB ? this.apiKey : '');
		storageWrite(this.storage.browser, key, this.keyKeep === AGENT_KEY_KEEP_BROWSER ? this.apiKey : '');
	}

	// a key pasted is a key to ask with: the tab chooses it
	keySet(text) {
		this.apiKey = String(text ?? '').trim();
		this.keyWrite();
		if (this.apiKey) this.keyChoiceSet(AGENT_KEY_CHOICE_BROWSER);
		else if (this.keyChoice === AGENT_KEY_CHOICE_BROWSER) this.keyChoiceSet(AGENT_KEY_CHOICE_DEFAULT);
	}

	keyKeepSet(keep) {
		this.keyKeep = keep === AGENT_KEY_KEEP_BROWSER ? AGENT_KEY_KEEP_BROWSER : AGENT_KEY_KEEP_TAB;
		this.keyWrite();
	}

	keyForget() {
		this.keySet('');
	}

	// ------------------------------------------------------------- what can be done

	// why no message can be sent now, in words ('' : one can)
	get unreadyReason() {
		if (this.status === AGENT_SERVICE_STATUS_IDLE || this.status === AGENT_SERVICE_STATUS_CONNECTING) return this.harnessCreate ? w('Getting ready…') : w('Reaching the service…');
		if (this.status !== AGENT_SERVICE_STATUS_READY) return this.message || w('The service is not reached.');
		if (!this.modelSelected) return w('The service lists no model for this account.');
		if (this.isKeyNeeded && this.keyResolved.source === AGENT_KEY_SOURCE_NONE) return this.keyMissingReason;
		return '';
	}

	// why the key chosen gives none for the model, in words
	get keyMissingReason() {
		const label = this.modelSelected?.label || this.modelSelected?.id || w('This model');
		if (!this.isKeyListOffered) return w('{model} is asked with a key of your own: paste one first.', { model: label });
		const { kind } = agentKeyChoiceRead(this.keyChoice);
		if (kind === AGENT_KEY_CHOICE_BROWSER) return w('{model} is asked with a key of your own: paste one into this browser first, or choose a key kept at the service.', { model: label });
		if (kind === KEY_SOURCE_OWN) return w('The key chosen is not one of yours for {model} any more: choose another key.', { model: label });
		if (kind === KEY_SOURCE_GROUP) return w('The key group chosen does not provide {model}: choose another key.', { model: label });
		return w('{model} is asked with a key: you keep no key for it at the service and no key group gives one. Add a key, or paste one into this browser.', { model: label });
	}

	// the keeper of the conversations the harness keeps (a service, for the account), null where it
	// keeps none: the host then keeps them itself (in the browser), or not at all
	get conversationKeeper() {
		return this.harness?.conversations ?? null;
	}

	// a session of the harness, asked of the model chosen here, with the key chosen here, whenever it asks
	sessionCreate(option = {}) {
		if (!this.harness) return null;
		return this.harness.sessionCreate({ modelGet: this.modelGet, ...(this.isKeyListOffered ? { keyChoiceGet: this.keyChoiceGet } : {}), ...option });
	}
}
