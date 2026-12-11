import { observable, runInAction } from 'mobx';
import { READ_LOADING, RemoteConsoleStore, storeObservableMake } from '../../../console/comp-mdx/kit/RemoteConsoleStore.js';
import { serviceApiCreate } from './ServiceApi.js';
import { answerIsJob, panelEventAnswer } from './ServiceModule.js';
import { ACTION_LABEL_BY_KIND, TEMPLATE_STATE_PAUSED, accessRoleHeld, configChangedKeyList, configDraftBuild, placeBuild } from './service-format.js';

// The state of the console of one backend service subsystem (doc/README.md#the-console). What every console
// of the remote backend keeps (what the service is, whether the session is served, the overview and
// its polling while an action is open, the writes, what is open over it) is the store of the kit
// below this one (remote-console: RemoteConsoleStore). Here: what a subsystem holds for the account,
// what was asked of one instance (its health), and what the reader is changing (the settings of an
// instance, as a draft until it is saved).
//
//   overview        { account, templateList, instanceList, infraList, status, actionList, actionOpenCount }
//   a write (instanceCreate, instanceEnableSet, …)   one request, then the overview read again
//   templateUseGet(template)                         who may use it, with who is listed where the
//                                                    account may change it (read once per template)
//   configDraftGet(instance)                         its settings as they are being changed
//   healthGet(serviceId)                             what its provider last said, asked by healthAsk
//   panelEvent(place, eventType, eventData)          what the panel a service brings asked (ServiceModule.js):
//                                                    place the id of an instance, or { templateName } for
//                                                    the panel of a template
//   templateStateSet(templateId, state, note)        a template paused, or active again

export { ACCESS_ERROR, ACCESS_OK, ACCESS_REFUSED, ACCESS_SIGNED_OUT, ACCESS_UNKNOWN } from '../../../console/comp-mdx/kit/RemoteConsoleStore.js';

const CONSUMER = { kind: 'component', id: 'remote-service.console', label: 'Backend service subsystem console' };

// the methods a component calls while it draws: they only read
const READ_METHOD_LIST = [
	'templateGet', 'templateOfNameGet', 'templateOfInstanceGet', 'instanceGet', 'instanceListOfTemplate', 'infraGet',
	'configDraftGet', 'configChangedKeyListGet', 'healthGet', 'templateWholeGet', 'templateUseGet',
];

export class ServiceStore extends RemoteConsoleStore {
	// what a template shows below its facts: its apis, the keys of its config, its instances
	templateView = 'api';
	// what an instance shows below its facts: its settings, the apis of its template, its health
	instanceView = 'setting';
	// the settings of an instance while they are changed: serviceId -> the whole config as it is to be
	configDraftById = new Map();
	// what the provider of an instance last said of it: serviceId -> { state, health, message, resourceList, timeAsked }
	healthById = new Map();
	// a template as whoever may change it is answered it (GET /template/get: who is listed): templateId -> { state, template }
	templateWholeById = new Map();

	constructor() {
		super({ consumer: CONSUMER, apiCreate: serviceApiCreate, metadataKey: 'remoteService', actionLabelByKind: ACTION_LABEL_BY_KIND });
		storeObservableMake(this, ServiceStore, {
			...Object.fromEntries(READ_METHOD_LIST.map((name) => [name, false])),
			configDraftById: observable.shallow, healthById: observable.shallow, templateWholeById: observable.shallow,
		});
	}

	resourceClear() {
		this.configDraftById.clear();
		this.healthById.clear();
		this.templateWholeById.clear();
	}

	// an instance that is gone has no draft and no health any more
	overviewApply(data) {
		const idSet = new Set((data.instanceList ?? []).map((one) => one.serviceId));
		for (const map of [this.configDraftById, this.healthById]) {
			for (const serviceId of [...map.keys()]) if (!idSet.has(serviceId)) map.delete(serviceId);
		}
	}

	actionResultPlaceGet(action) {
		return action.target?.kind === 'instance' && action.target?.id && this.instanceGet(action.target.id) ? placeBuild('instance', action.target.id) : '';
	}

	// --------------------------------------------------------------- what the subsystem holds

	get templateList() { return this.overview?.templateList ?? []; }
	get instanceList() { return this.overview?.instanceList ?? []; }
	get infraList() { return this.overview?.infraList ?? []; }
	get account() { return this.overview?.account ?? {}; }

	templateGet(templateId) { return this.templateList.find((one) => one.templateId === templateId); }
	templateOfNameGet(name) { return this.templateList.find((one) => one.name === name); }
	// the template an instance was made of, as it is registered now (undefined: no longer, or not shown to the account)
	templateOfInstanceGet(instance) { return this.templateGet(instance?.template?.templateId); }
	instanceGet(serviceId) { return this.instanceList.find((one) => one.serviceId === serviceId); }
	instanceListOfTemplate(templateId) { return this.instanceList.filter((one) => one.template?.templateId === templateId); }
	infraGet(name) { return this.infraList.find((one) => one.name === name); }

	// whether the account changes what other accounts find (the level system of the access rules).
	// for what the console shows, never a permission: the subsystem decides at the request. the subsystem
	// may say it itself (account.isSystemServed); else it is read from its rules and the roles of
	// the session, and a subsystem that signs nobody in serves whoever reaches it
	get isSystemServed() {
		if (typeof this.account.isSystemServed === 'boolean') return this.account.isSystemServed;
		if (!this.isAuthNeeded) return true;
		const access = this.service.data?.access ?? {};
		const roleList = this.providerRef && this.authStore ? this.authStore.sessionGet(this.providerRef).identity?.roleList ?? [] : [];
		return accessRoleHeld(access.system ?? access.use, roleList);
	}

	// why the account may not change a template (who uses it, its state), in words ('' : it may)
	get systemReason() {
		if (this.isSystemServed) return '';
		return `Who may use a template, and its state, change what other accounts find: the subsystem asks ${this.systemRoleText} for it`;
	}

	// what the level system asks, in words: "the role x" (or "a role this account does not hold")
	get systemRoleText() {
		const ruleList = this.service.data?.access?.system ?? [];
		const roleText = ruleList.map((rule) => rule.role).filter(Boolean).join(' or ');
		return roleText ? `the role ${roleText}` : 'a role this account does not hold';
	}

	// a template with who is listed: the overview leaves the lists out (who else may use a template
	// is no account's to read), and the template asked for alone answers them to whoever may change
	// them. read once per template, by an account served at the level system only
	templateWholeGet(templateId) {
		if (!this.isSystemServed) return undefined;
		const read = this.templateWholeById.get(templateId);
		if (!read) this.readLater(`templateWhole|${templateId}`, () => this.readInto(this.templateWholeById, templateId, () => this.api.templateGet({ templateId }), (data) => ({ template: data.template })));
		return read ?? READ_LOADING;
	}

	// who may use a template, as known best: { use, isListKnown }
	templateUseGet(template) {
		const whole = this.templateWholeGet(template?.templateId)?.template;
		return whole ? { use: whole.use ?? {}, isListKnown: true } : { use: template?.use ?? {}, isListKnown: false };
	}

	// ------------------------------------------------------------------------ what is shown

	templateViewSet(view) { this.templateView = view; }
	instanceViewSet(view) { this.instanceView = view; }

	// -------------------------------------------------------------------------- instances

	// an instance made at once, named by the subsystem: what a form would ask is changed afterwards
	instanceCreate(template) {
		return this.write(() => this.api.instanceCreate({ templateId: template.templateId }), { done: `An instance of ${template.expose?.meta?.label ?? template.name} is made.` });
	}

	instanceRename(serviceId, name) {
		return this.write(() => this.api.instanceUpdate({ serviceId, name }), { isQuiet: true });
	}

	instanceEnableSet(serviceId, isEnabled) {
		return this.write(() => this.api.instanceEnable({ serviceId, isEnabled }), { isQuiet: true, done: isEnabled ? 'The instance is enabled.' : 'The instance is disabled: its calls are refused.' });
	}

	instanceDelete(serviceId) {
		return this.write(() => this.api.instanceDelete({ serviceId }), { isQuiet: true, done: 'The instance is removed.' });
	}

	// --------------------------------------------------------- the settings of an instance

	// the settings as they are being changed: the draft, else what the instance holds with the
	// defaults of its template
	configDraftGet(instance) {
		const defineList = this.templateOfInstanceGet(instance)?.expose?.configDefineList ?? [];
		return this.configDraftById.get(instance.serviceId) ?? configDraftBuild(defineList, instance.config);
	}

	configChangedKeyListGet(instance) {
		const draft = this.configDraftById.get(instance.serviceId);
		if (!draft) return [];
		return configChangedKeyList(this.templateOfInstanceGet(instance)?.expose?.configDefineList ?? [], instance.config, draft);
	}

	configDraftSet(instance, key, value) {
		this.configDraftById.set(instance.serviceId, { ...this.configDraftGet(instance), [key]: value });
	}

	configDraftReset(serviceId) { this.configDraftById.delete(serviceId); }

	// the draft written once, as the whole config; kept when the subsystem refuses it
	async configSave(instance) {
		const draft = this.configDraftById.get(instance.serviceId);
		if (!draft) return { code: 0 };
		const result = await this.write(() => this.api.instanceUpdate({ serviceId: instance.serviceId, config: draft }), { done: `The settings of ${instance.name} are saved.` });
		if (result.code === 0) runInAction(() => this.configDraftById.delete(instance.serviceId));
		return result;
	}

	// ------------------------------------------------------------------- health and calls

	healthGet(serviceId) { return this.healthById.get(serviceId); }

	// the provider of an instance asked how it is, once: what it holds that costs now
	async healthAsk(serviceId) {
		if (!this.api || this.healthById.get(serviceId)?.state === 'loading') return;
		this.healthById.set(serviceId, { ...(this.healthById.get(serviceId) ?? {}), ...READ_LOADING });
		const result = await this.api.instanceGet({ serviceId, isHealthAsked: 'true' });
		runInAction(() => {
			const instance = result.data?.instance;
			this.healthById.set(serviceId, result.code === 0
				? { state: 'ready', health: instance?.health ?? '', message: instance?.healthMessage ?? '', resourceList: instance?.resourceList ?? instance?.healthResourceList ?? [], timeAsked: Date.now() }
				: { state: 'error', message: result.message, timeAsked: Date.now() });
		});
	}

	// one api of an instance called as the account, from the console: its own answer, whatever it
	// is; what the instance holds may have changed, so the overview is read again
	async apiTry(serviceId, apiName, params) {
		this.busyCount += 1;
		const result = await this.api.apiCall({ target: { serviceId }, api: apiName, params });
		runInAction(() => { this.busyCount -= 1; });
		void this.overviewRead();
		return result;
	}

	// an event of the panel a service brings for an instance or a template (the view Manage:
	// ServiceManage.jsx), answered through the client of the console, as the account of the console.
	// no write of the console: a panel asks often, and says itself what it was refused. an async api
	// it called is a job of the subsystem, so the overview is read again and the console shows it at work
	async panelEvent(place, eventType, eventData) {
		if (!this.api) return { code: -1, message: 'the console is not connected to a subsystem', data: null };
		const result = await panelEventAnswer(this.api, place, eventType, eventData);
		if (eventType === 'serviceApiCallRequest' && answerIsJob(result)) void this.overviewRead();
		return result;
	}

	// ----------------------------------------------------------------- templates and infra

	// the whole of it written once; the answer is the template as it stands, with who is listed
	async templateUseSet(templateId, use) {
		const result = await this.write(() => this.api.templateUseSet({ templateId, use }), { isQuiet: true, done: 'Who may use the template is saved.' });
		if (result.code === 0 && result.data?.template) runInAction(() => this.templateWholeById.set(templateId, { state: 'ready', template: result.data.template }));
		return result;
	}

	// a template paused, or active again: while it is paused every call of its instances is refused,
	// for every account, and no instance is made of it. note: why, kept with the state. the answer is
	// the template as it stands, with who is listed
	async templateStateSet(templateId, state, note = '') {
		const result = await this.write(() => this.api.templateStateSet({ templateId, state, note }), {
			isQuiet: true, done: state === TEMPLATE_STATE_PAUSED ? 'The template is paused: the calls of its instances are refused.' : 'The template is active: the calls of its instances are answered.',
		});
		if (result.code === 0 && result.data?.template) runInAction(() => this.templateWholeById.set(templateId, { state: 'ready', template: result.data.template }));
		return result;
	}

	infraRouteSet(name, serviceId) {
		return this.write(() => this.api.infraRoute({ name, serviceId: serviceId ?? '' }), { done: serviceId ? `${name} is routed to that instance.` : `${name} is routed by the subsystem again.` });
	}
}
