import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PANEL_PLACEMENT, answerIsJob, moduleRead, moduleStateGet, moduleSubscribe, operatorPanelDefineGet, panelDefineGet, panelEventAnswer, panelOfModuleGet, panelPropsBuild } from './ServiceModule.js';

const MODULE = { url: 'https://site.example.com/m/', version: 'v1', entry: 'remoteEntry.js', container: 'serviceTalk', module: './module', entryUrl: 'https://site.example.com/m/remoteEntry.js?v=v1' };
const DASHBOARD_DEFAULT = { id: 'default', export: 'TalkDashboard', label: 'Talks' };
const DASHBOARD_CONFIG = { id: 'config', export: 'TalkManageDashboard', label: 'Manage' };
const DASHBOARD_OPERATOR = { id: 'operator', export: 'TalkOperatorDashboard', label: 'Groups' };

test('the dashboard an instance is managed with', () => {
	const template = { name: 'talk', module: MODULE, expose: { dashboardList: [DASHBOARD_DEFAULT, DASHBOARD_CONFIG] } };
	assert.equal(panelDefineGet(template), DASHBOARD_CONFIG);
	// the one that only shows, where a service declares no other
	assert.equal(panelDefineGet({ ...template, expose: { dashboardList: [DASHBOARD_DEFAULT, { id: 'stat', export: 'TalkStat' }] } }), DASHBOARD_DEFAULT);
	// no module, no dashboard of those ids, a dashboard naming no export: no panel
	assert.equal(panelDefineGet({ ...template, module: null }), null);
	assert.equal(panelDefineGet({ ...template, module: { ...MODULE, entryUrl: '' } }), null);
	assert.equal(panelDefineGet({ ...template, expose: { dashboardList: [{ id: 'stat', export: 'TalkStat' }] } }), null);
	assert.equal(panelDefineGet({ ...template, expose: { dashboardList: [{ id: 'config' }] } }), null);
	assert.equal(panelDefineGet({ ...template, expose: {} }), null);
	assert.equal(panelDefineGet(undefined), null);
});

test('the props of the panel are those of a dashboard', () => {
	const instance = { serviceId: 's1', name: 'Talks', template: { name: 'talk', templateId: 't1' }, config: { keepDay: 30 } };
	const template = { templateId: 't1', name: 'talk', module: MODULE };
	const onEvent = async () => ({ code: 0, message: '', data: null });
	const props = panelPropsBuild({ instance, template, define: DASHBOARD_CONFIG, onEvent });
	assert.deepEqual(props.data, { state: {} });
	assert.equal(props.config.placement, PANEL_PLACEMENT);
	assert.equal(props.config.placement, 'serviceConsole');
	assert.deepEqual(props.config.service, { templateName: 'talk', dashboardId: 'config', serviceId: 's1', instance, template, backendStatus: 'up' });
	assert.deepEqual(props.config.state, { isWritable: false, unavailableReason: 'a console keeps no dashboard state' });
	assert.equal(props.onEvent, onEvent);
});

// a client of the contract standing in: it notes what it was asked and answers what the test says
function apiFake(answer) {
	const callList = [];
	const route = (name) => async (args) => {
		callList.push({ name, args });
		if (answer[name] instanceof Error) throw answer[name];
		return answer[name];
	};
	return { callList, apiCall: route('apiCall'), jobGet: route('jobGet'), instanceResolve: route('instanceResolve') };
}

test('a call of the panel goes to the instance of the place, and is answered as a dashboard is', async () => {
	const api = apiFake({ apiCall: { code: 0, message: '', data: { spaceList: [] } } });
	assert.deepEqual(await panelEventAnswer(api, 's1', 'serviceApiCallRequest', { api: 'spaceList', params: { limit: 3 } }), { code: 0, message: '', data: { spaceList: [] } });
	assert.deepEqual(api.callList, [{ name: 'apiCall', args: { target: { serviceId: 's1' }, api: 'spaceList', params: { limit: 3 } } }]);
	// a target of its own, and no params
	await panelEventAnswer(api, 's1', 'serviceApiCallRequest', { api: 'modelList', target: { infra: 'llm' } });
	assert.deepEqual(api.callList[1].args, { target: { infra: 'llm' }, api: 'modelList', params: {} });
	// a refusal is the answer, unchanged
	const refused = apiFake({ apiCall: { code: -4, message: 'the service talk is paused', data: { reason: 'templatePaused' } } });
	assert.deepEqual(await panelEventAnswer(refused, 's1', 'serviceApiCallRequest', { api: 'spaceList' }), { code: -4, message: 'the service talk is paused', data: { reason: 'templatePaused' } });
	// an event that names no api asks nothing
	assert.equal((await panelEventAnswer(api, 's1', 'serviceApiCallRequest', {})).code, -1);
	assert.equal(api.callList.length, 2);
});

test('the dashboard a template is managed with, by whoever runs the backend', () => {
	const template = { name: 'talk', module: MODULE, expose: { dashboardList: [DASHBOARD_DEFAULT, DASHBOARD_CONFIG, DASHBOARD_OPERATOR] } };
	assert.equal(operatorPanelDefineGet(template), DASHBOARD_OPERATOR);
	// the one of an instance is never it
	assert.equal(panelDefineGet(template), DASHBOARD_CONFIG);
	assert.equal(operatorPanelDefineGet({ ...template, expose: { dashboardList: [DASHBOARD_CONFIG] } }), null);
	assert.equal(operatorPanelDefineGet({ ...template, module: null }), null);
	// the props of the panel of a template: no instance, the template by its name
	const props = panelPropsBuild({ instance: null, template: { templateId: 't1', name: 'talk', module: MODULE }, define: DASHBOARD_OPERATOR, onEvent: async () => ({ code: 0 }) });
	assert.equal(props.config.service.dashboardId, 'operator');
	assert.equal(props.config.service.serviceId, '');
	assert.equal(props.config.service.templateName, 'talk');
});

test("the panel of a template asks the account's own instance of it, and a secret goes as the secret of the call", async () => {
	const api = apiFake({ apiCall: { code: 0, message: '', data: { groupList: [] } } });
	await panelEventAnswer(api, { templateName: 'llm' }, 'serviceApiCallRequest', { api: 'groupList' });
	assert.deepEqual(api.callList[0].args, { target: { templateName: 'llm' }, api: 'groupList', params: {} });
	await panelEventAnswer(api, { templateName: 'llm' }, 'serviceApiCallRequest', { api: 'groupKeyAdd', params: { groupId: 'g1' }, secret: { apiKey: 'sk-1' } });
	assert.deepEqual(api.callList[1].args, { target: { templateName: 'llm' }, api: 'groupKeyAdd', params: { groupId: 'g1' }, secret: { apiKey: 'sk-1' } });
	// the instance of a place carries one the same way
	await panelEventAnswer(api, 's1', 'serviceApiCallRequest', { api: 'keyAdd', params: { label: 'work' }, secret: { apiKey: 'sk-2' } });
	assert.deepEqual(api.callList[2].args, { target: { serviceId: 's1' }, api: 'keyAdd', params: { label: 'work' }, secret: { apiKey: 'sk-2' } });
	// a secret that is no mapping asks nothing
	assert.equal((await panelEventAnswer(api, 's1', 'serviceApiCallRequest', { api: 'keyAdd', secret: 'sk-3' })).code, -1);
	assert.equal(api.callList.length, 3);
	// a job of the panel of a template names its instance
	assert.equal((await panelEventAnswer(api, { templateName: 'llm' }, 'serviceJobGetRequest', { jobId: 'j1' })).code, -1);
});

test('an async api is answered as its job, and the job is read', async () => {
	const job = { jobId: 'j1', api: 'reindex', serviceId: 's1', status: 'queued' };
	const api = apiFake({ apiCall: { code: 0, message: '', data: { job } }, jobGet: { code: 0, message: '', data: { job: { ...job, status: 'done', result: { code: 0, data: { count: 2 } } } } } });
	const started = await panelEventAnswer(api, 's1', 'serviceApiCallRequest', { api: 'reindex' });
	assert.deepEqual(started.data, job);
	assert.equal(answerIsJob(started), true);
	assert.equal(answerIsJob({ code: 0, data: { spaceList: [] } }), false);
	const read = await panelEventAnswer(api, 's1', 'serviceJobGetRequest', { jobId: 'j1' });
	assert.equal(read.data.status, 'done');
	assert.deepEqual(api.callList[1], { name: 'jobGet', args: { serviceId: 's1', jobId: 'j1' } });
	// the job of another instance names it
	await panelEventAnswer(api, 's1', 'serviceJobGetRequest', { jobId: 'j2', serviceId: 's2' });
	assert.deepEqual(api.callList[2].args, { serviceId: 's2', jobId: 'j2' });
	assert.equal((await panelEventAnswer(api, 's1', 'serviceJobGetRequest', {})).code, -1);
});

test('a target is resolved, and what a console does not answer is refused', async () => {
	const instance = { serviceId: 's9', name: 'LLM access' };
	const api = apiFake({ instanceResolve: { code: 0, message: '', data: { instance } } });
	assert.deepEqual((await panelEventAnswer(api, 's1', 'serviceResolveRequest', { target: { infra: 'llm' } })).data, instance);
	assert.deepEqual(api.callList[0], { name: 'instanceResolve', args: { infra: 'llm' } });
	const state = await panelEventAnswer(api, 's1', 'dashboardStateSetRequest', { state: { section: 'prompt' } });
	assert.deepEqual(state, { code: -1, message: 'a console keeps no dashboard state', data: null });
	for (const eventType of ['serviceBindRequest', 'serviceRefreshRequest', 'somethingElse', '']) {
		const answer = await panelEventAnswer(api, 's1', eventType, {});
		assert.equal(answer.code, -1);
		assert.match(answer.message, /does not answer/);
	}
	assert.equal(api.callList.length, 1);
});

test('a client that throws, or answers nothing, is an answer all the same', async () => {
	const thrown = await panelEventAnswer(apiFake({ apiCall: new Error('the network is down') }), 's1', 'serviceApiCallRequest', { api: 'spaceList' });
	assert.deepEqual(thrown, { code: -1, message: 'the network is down', data: null });
	const nothing = await panelEventAnswer(apiFake({ apiCall: undefined }), 's1', 'serviceApiCallRequest', { api: 'spaceList' });
	assert.deepEqual(nothing, { code: -1, message: 'the subsystem did not answer', data: null });
});

test('a module is loaded once per address, and a failed load stays failed', async () => {
	const seenList = [];
	const stop = moduleSubscribe(() => seenList.push('changed'));
	const loadList = [];
	const moduleExports = { TalkManageDashboard: () => null };
	const load = async (entryUrl, moduleName) => {
		loadList.push([entryUrl, moduleName]);
		return entryUrl.includes('broken') ? { code: -1, message: 'the module did not load: 404', data: null } : { code: 0, message: '', data: moduleExports };
	};
	assert.equal(moduleStateGet('https://a.example.com/remoteEntry.js'), undefined);
	assert.equal(moduleRead('https://a.example.com/remoteEntry.js', './module', load).status, 'loading');
	// asked again while it loads, and after: the same load
	assert.equal(moduleRead('https://a.example.com/remoteEntry.js', './module', load).status, 'loading');
	await new Promise((resolve) => setTimeout(resolve, 0));
	assert.deepEqual(moduleStateGet('https://a.example.com/remoteEntry.js'), { status: 'ready', module: moduleExports, message: '' });
	assert.equal(moduleRead('https://a.example.com/remoteEntry.js', './module', load).status, 'ready');
	assert.deepEqual(loadList, [['https://a.example.com/remoteEntry.js', './module']]);

	moduleRead('https://broken.example.com/remoteEntry.js', './module', load);
	moduleRead('https://thrown.example.com/remoteEntry.js', './module', async () => { throw new Error('no init'); });
	await new Promise((resolve) => setTimeout(resolve, 0));
	assert.deepEqual(moduleStateGet('https://broken.example.com/remoteEntry.js'), { status: 'error', module: null, message: 'the module did not load: 404' });
	assert.match(moduleStateGet('https://thrown.example.com/remoteEntry.js').message, /no init/);
	// a browser keeps the failure of an import: it is not asked again
	assert.equal(moduleRead('https://broken.example.com/remoteEntry.js', './module', load).status, 'error');
	assert.equal(loadList.length, 2);
	// every change was told: loading and its end, for three addresses
	assert.equal(seenList.length, 6);
	stop();
});

test('the component a dashboard names, of a loaded module', () => {
	const Panel = () => null;
	assert.deepEqual(panelOfModuleGet({ TalkManageDashboard: Panel }, DASHBOARD_CONFIG), { Panel, message: '' });
	const missing = panelOfModuleGet({ TalkDashboard: Panel }, DASHBOARD_CONFIG);
	assert.equal(missing.Panel, null);
	assert.match(missing.message, /no export TalkManageDashboard/);
});
