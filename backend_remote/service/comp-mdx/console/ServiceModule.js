import { apiAnswerRead, pick } from '../backend/service-backend-subsystem.js';

// The panel a service brings for its own instances, as the console of the subsystem holds it
// (doc/README.md#the-console: the view Manage of an instance). A template may bring a federated
// module (template.module) and declare dashboards in it (template.expose.dashboardList); the
// console loads the module, takes the dashboard that manages an instance, and hands it what the
// frame of a dashboard hands it in a document: { data, config, onEvent }
// (main/doc_page_impl_service_dashboard.md#dashboard-props). So a service writes one panel, and it
// stands in a document, in the Services tab of a page, and here.
//
//   panelDefineGet(template)        the dashboard an instance is managed with: the one of the id
//                                   "config", else "default"; null when the template brings none
//   operatorPanelDefineGet(template)
//                                   the dashboard the TEMPLATE is managed with, by whoever runs the
//                                   backend (what the service keeps for every account): the one of
//                                   the id "operator"; null when the template brings none
//   panelPropsBuild({ … })          the props of the panel: placement "serviceConsole", the instance
//                                   (none for the panel of a template) and its template as the console
//                                   lists them, no state to write
//   panelEventAnswer(api, place, eventType, eventData)
//                                   what the console answers an event of the panel with. place: the id
//                                   of the instance of the place, or the target of the panel of a
//                                   template ({ templateName }: the account's own instance of it)
//   moduleRead / moduleStateGet / moduleSubscribe
//                                   the modules this page loaded, one per address of an entry
//
// Nothing here draws (ServiceManage.jsx does), so it is tested without a page (ServiceModule.test.js).

export const PANEL_PLACEMENT = 'serviceConsole';
// the dashboards a console manages an instance with, the first a template declares
const PANEL_ID_LIST = ['config', 'default'];
// the dashboard a template is managed with, by whoever runs the backend
export const PANEL_ID_OPERATOR = 'operator';
const STATE_REASON = 'a console keeps no dashboard state';

function dashboardOfIdGet(template, idList) {
	const module = template?.module;
	if (!module?.entryUrl || !module.module) return null;
	const dashboardList = Array.isArray(template.expose?.dashboardList) ? template.expose.dashboardList : [];
	for (const id of idList) {
		const define = dashboardList.find((one) => one?.id === id && typeof one.export === 'string' && one.export !== '');
		if (define) return define;
	}
	return null;
}

export function panelDefineGet(template) {
	return dashboardOfIdGet(template, PANEL_ID_LIST);
}

export function operatorPanelDefineGet(template) {
	return dashboardOfIdGet(template, [PANEL_ID_OPERATOR]);
}

// instance, template: as the overview of the console lists them. define: panelDefineGet(template).
// onEvent(type, data) -> a promise of { code, message, data }
export function panelPropsBuild({ instance, template, define, onEvent }) {
	return {
		data: { state: {} },
		config: {
			placement: PANEL_PLACEMENT,
			service: {
				templateName: instance?.template?.name ?? template?.name ?? '',
				dashboardId: define?.id ?? '',
				serviceId: instance?.serviceId ?? '',
				instance,
				template,
				// the console shows a place only while its subsystem answers
				backendStatus: 'up',
			},
			state: { isWritable: false, unavailableReason: STATE_REASON },
		},
		onEvent,
	};
}

// The events of a dashboard, as a console answers them. api: the client of the contract
// (ServiceApi.js); place: the id of the instance of the place, or the target of the panel of a
// template ({ templateName }). Every answer is { code, message, data }, whatever happens: a panel is
// never thrown at.
//   serviceApiCallRequest { api, params, target?, secret? }
//                                                    the instance of the place unless a target is
//                                                    named: a sync api its own answer, an async
//                                                    api its job. secret: what the call carries
//                                                    beside its parameters, kept by nobody (a key
//                                                    pasted), sent as the secret of the call
//   serviceJobGetRequest  { jobId, serviceId? }      the job
//   serviceResolveRequest { target }                 the instance a call of the target goes to
//   anything else                                    -1: a console keeps no state of a dashboard,
//                                                    binds none, and is asked again by its own bar
export async function panelEventAnswer(api, place, eventType, eventData = {}) {
	const data = eventData ?? {};
	const serviceId = typeof place === 'string' ? place : '';
	const targetOfPlace = typeof place === 'string' ? { serviceId: place } : place;
	try {
		if (eventType === 'serviceApiCallRequest') {
			if (typeof data.api !== 'string' || data.api === '') return refusal('serviceApiCallRequest names an api: { api, params }');
			if (data.secret !== undefined && (data.secret === null || typeof data.secret !== 'object' || Array.isArray(data.secret))) return refusal('the secret of a call is a mapping: { apiKey }');
			const result = answerRead(await api.apiCall({ target: data.target ?? targetOfPlace, api: data.api, params: data.params ?? {}, ...(data.secret ? { secret: data.secret } : {}) }));
			return apiAnswerRead(result, data.api);
		}
		if (eventType === 'serviceJobGetRequest') {
			if (typeof data.jobId !== 'string' || data.jobId === '') return refusal('serviceJobGetRequest names a job: { jobId }');
			if (!(data.serviceId ?? serviceId)) return refusal('serviceJobGetRequest of the panel of a template names the instance of the job: { jobId, serviceId }');
			return pick('job')(answerRead(await api.jobGet({ serviceId: data.serviceId ?? serviceId, jobId: data.jobId })));
		}
		if (eventType === 'serviceResolveRequest') return pick('instance')(answerRead(await api.instanceResolve(data.target ?? targetOfPlace)));
		if (eventType === 'dashboardStateSetRequest') return refusal(STATE_REASON);
		return refusal(`the console of the subsystem does not answer ${eventType || 'an event without a type'}`);
	} catch (error) {
		return refusal(String(error?.message ?? error));
	}
}

const refusal = (message) => ({ code: -1, message, data: null });

// what a client answered as the one shape, whatever it answered
function answerRead(result) {
	if (!result || typeof result.code !== 'number') return refusal('the subsystem did not answer');
	return { code: result.code, message: String(result.message ?? ''), data: result.data ?? null };
}

// whether an answer of serviceApiCallRequest is the job of an async api (the console then shows
// the action it runs as)
export function answerIsJob(result) {
	return result?.code === 0 && typeof result.data?.jobId === 'string' && typeof result.data?.status === 'string';
}

// --------------------------------------------------------------------------- the modules
//
// A module is loaded once per address of its entry, for the whole page: the address carries the
// version of the template, so another version is another address. A load that failed stays failed:
// a browser keeps the failure of an import for as long as the page lives, and asking again would
// answer the same, so what is offered then is the page loaded again.
//
//   state   { status: loading | ready | error, module, message }

const MODULE_LOADING = { status: 'loading', module: null, message: '' };
const stateByUrl = new Map();
const listenerSet = new Set();

export function moduleStateGet(entryUrl) {
	return stateByUrl.get(entryUrl);
}

// called when the state of any module changed -> the function that stops it
export function moduleSubscribe(listener) {
	listenerSet.add(listener);
	return () => listenerSet.delete(listener);
}

// the module of an entry, loaded unless it was: load(entryUrl, moduleName) -> { code, message, data }
// (remoteModuleLoad of the page). answers its state as it is now
export function moduleRead(entryUrl, moduleName, load) {
	const before = stateByUrl.get(entryUrl);
	if (before) return before;
	stateSet(entryUrl, MODULE_LOADING);
	Promise.resolve()
		.then(() => load(entryUrl, moduleName))
		.then(
			(result) => (result?.code === 0 && result.data
				? { status: 'ready', module: result.data, message: '' }
				: { status: 'error', module: null, message: String(result?.message || 'the module did not load') }),
			(error) => ({ status: 'error', module: null, message: `the module did not load: ${String(error?.message ?? error)}` }),
		)
		.then((state) => stateSet(entryUrl, state));
	return MODULE_LOADING;
}

function stateSet(entryUrl, state) {
	stateByUrl.set(entryUrl, state);
	for (const listener of [...listenerSet]) listener();
}

// what of a loaded module the console draws: the component a dashboard names, or why not
//   -> { Panel, message }
export function panelOfModuleGet(module, define) {
	const Panel = module?.[define?.export];
	if (typeof Panel === 'function' || (Panel && typeof Panel === 'object')) return { Panel, message: '' };
	return { Panel: null, message: `the module of the service has no export ${define?.export ?? ''}: its declaration names a dashboard its build does not hold` };
}
