import { publicCall, serviceApiCreate } from '../console/ServiceApi.js';
import { serviceChannelCreate } from './service-channel.js';

// The service backend type remote-service.subsystem (../../service-backend-type.yaml): how the
// service layer of a page reaches the backend service subsystem of a remote backend
// (main/doc_page_impl_service_dashboard.md#service-backends-of-a-page). A doc page names a backend
// of this type in .doc-page/service.yaml:
//
//   backendList:
//     - id: cloud
//       type: remote-service.subsystem
//       config: { url: https://… }
//       auth: { provider: frontend:{id} }
//
// The page makes one client per backend and asks it as it asks the backend of a desk: the same
// calls, each answering { code, message, data }, and data in the shapes the client of a desk
// answers (an instance itself, a job itself), so nothing above tells the two apart but by the
// codes (doc/remote-service-contract.md#request-rules). One client of the contract exists in this
// package (console/ServiceApi.js): the driver only names its calls as the page does.
//
//   configProblemGet(config)      '' | why the config of a backend does not read
//   clientCreate({ backend, credentialGet, clientInstanceIdGet, fetchFn? })
//     backend              the entry of backendList: { id, type, label, config, auth }
//     credentialGet        () -> { code, message, data: { token } } of the auth layer; undefined when
//                          the backend names no auth provider
//     clientInstanceIdGet  () -> the id of this running page
//     WebSocketClass       the websocket of the page (a test hands its own)
//   -> { statusGet, registryGet, templateGet, instanceCreate, instanceUpdate, instanceEnableSet,
//        instanceDelete, instanceResolve, apiCall, jobGet, apiStream, moduleOfTemplateGet, channelClose }
//
//   templateGet(target)   one template as the registry lists it ({ templateId } | { templateName }): what a
//                         page learns of a template where it is answered no registry (a tab that uses the
//                         account through a link: @react-doc/backend_remote/account-link/doc/README.md)
//
//   apiCall(target, api, params, { secret }?)
//     secret: what the call carries that is kept nowhere (a key of the person's own)
//   apiStream(target, api, params, { onFrame, signal, secret }?)
//     one call of a stream api (or an async one), LISTENED TO: the frames it emits are handed to
//     onFrame as they are made, and the promise answers the api's own { code, message, data } when
//     it ended. the call is made over https; the frames come on the channel of the subsystem
//     (service-channel.js), opened by the first call that listens. where there is no channel (the
//     subsystem has none, the page has no websocket) the call is answered all the same: its job
//     is read until it is done, and no frame arrives. signal (an AbortSignal): the page stops
//     listening, and answers -11; whoever emits finds nobody listening and stops. isListenOff: the
//     call is made without listening, and no channel is opened for it (whoever asks is given none:
//     a link that only reads)
//   moduleOfTemplateGet(template)
//     where the federated module of a template is loaded from: { entryUrl, module } | null

export function configProblemGet(config) {
	const url = config?.url;
	if (typeof url !== 'string' || url.trim() === '') return 'config.url says where the backend service subsystem is reached: an http(s) address';
	let parsed;
	try {
		parsed = new URL(url);
	} catch {
		return `config.url is no address: ${url}`;
	}
	if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return `config.url is an http(s) address, not ${parsed.protocol}//`;
	return '';
}

// what a route answers inside a key ({ instance }, { job }) as the thing itself
export const pick = (key) => (result) => (result.code === 0 && result.data && typeof result.data === 'object' && key in result.data ? { ...result, data: result.data[key] } : result);

// the answer of an async api is { job } at the subsystem, and the job itself at a desk: told from
// what a sync api answered by its one key and by the job naming this very api
export function apiAnswerRead(result, apiName) {
	const job = result.data?.job;
	const isJob = result.code === 0 && job && typeof job === 'object' && typeof job.jobId === 'string' && job.api === apiName && Object.keys(result.data).length === 1;
	return isJob ? { ...result, data: job } : result;
}

export const CODE_STOPPED = -11;
const CODE_NOT_READY = -4;
const REASON_CHANNEL_CLOSED = 'channelClosed';
const JOB_POLL_MS_LIST = [300, 500, 800, 1200, 2000];
// how long the end of a call is waited for after its channel was lost, before its job is read
const CALL_ID_CHARS = 'abcdefghijklmnopqrstuvwxyz0123456789';

function callIdMake() {
	let id = 'c';
	for (let index = 0; index < 20; index += 1) id += CALL_ID_CHARS[Math.floor(Math.random() * CALL_ID_CHARS.length)];
	return id;
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function clientCreate({ backend, credentialGet, clientInstanceIdGet, fetchFn, WebSocketClass }) {
	const api = serviceApiCreate({ url: backend?.config?.url, credentialGet, clientInstanceIdGet, fetchFn });
	const channel = serviceChannelCreate({ channelOpen: () => api.channelOpen({}), WebSocketClass });

	// the job of a call read until it is done -> the api's own answer
	const jobWait = async (job, signal) => {
		for (let round = 0; ; round += 1) {
			if (signal?.aborted) return { code: CODE_STOPPED, message: 'stopped', data: null };
			const read = await api.jobGet({ serviceId: job.serviceId, jobId: job.jobId });
			if (read.code !== 0) return read;
			if (read.data?.job?.status === 'done') return read.data.job.result ?? { code: -1, message: 'the job ended without a result', data: null };
			await wait(JOB_POLL_MS_LIST[Math.min(round, JOB_POLL_MS_LIST.length - 1)]);
		}
	};

	const apiStream = async (target, apiName, params, { onFrame, signal, secret, isListenOff = false } = {}) => {
		const body = { target, api: apiName, params: params ?? {}, ...(secret ? { secret } : {}) };
		const status = await api.statusGet();
		const isChannelOn = !isListenOff && status.code === 0 && status.data?.channel?.isOn === true;
		for (let attempt = 0; attempt < 2 && isChannelOn; attempt += 1) {
			if (signal?.aborted) return { code: CODE_STOPPED, message: 'stopped', data: null };
			const callId = callIdMake();
			let endResolve;
			const ended = new Promise((resolve) => { endResolve = resolve; });
			const listened = await channel.listen(callId, {
				onFrame,
				onEnd: (result) => endResolve({ kind: 'end', result }),
				onLost: () => endResolve({ kind: 'lost' }),
			});
			// no channel now: answered as a job below
			if (listened.code !== 0) break;
			const called = await api.apiCall({ ...body, listen: { channelId: listened.data.channelId, callId } });
			if (called.code !== 0) {
				channel.forget(callId);
				// the channel closed between the two: opened anew, and the call made once more
				if (called.code === CODE_NOT_READY && called.data?.reason === REASON_CHANNEL_CLOSED && attempt === 0) {
					channel.close();
					continue;
				}
				return called;
			}
			const job = called.data?.job;
			if (!job) {
				// a sync api answered at once: its answer is the answer
				channel.forget(callId);
				return called;
			}
			const stopped = new Promise((resolve) => {
				if (signal) signal.addEventListener('abort', () => resolve({ kind: 'stopped' }), { once: true });
			});
			const how = await Promise.race([ended, stopped]);
			if (how.kind === 'end') return how.result;
			if (how.kind === 'stopped') {
				// nobody listens any more: whoever emits finds that at its next frame, and stops
				channel.forget(callId, { isClosing: true });
				return { code: CODE_STOPPED, message: 'stopped', data: null };
			}
			// the channel was lost under the call: the call goes on, and its job says how it ended
			return jobWait(job, signal);
		}
		const called = await api.apiCall(body);
		if (called.code !== 0 || !called.data?.job) return called;
		return jobWait(called.data.job, signal);
	};

	return {
		statusGet: () => api.statusGet(),
		// { account, templateList, instanceList, infraList, status }: everything, in one answer
		registryGet: () => api.registryGet({}),
		templateGet: (target) => api.templateGet(target ?? {}).then(pick('template')),
		instanceCreate: ({ templateId, templateName, name, description, config } = {}) => api.instanceCreate({ templateId, templateName, name, description, config }).then(pick('instance')),
		instanceUpdate: ({ serviceId, name, description, config } = {}) => api.instanceUpdate({ serviceId, name, description, config }).then(pick('instance')),
		instanceEnableSet: (serviceId, isEnabled) => api.instanceEnable({ serviceId, isEnabled: isEnabled === true }).then(pick('instance')),
		instanceDelete: (serviceId) => api.instanceDelete({ serviceId }),
		// the instance a call of a target goes to, as listed
		instanceResolve: (target) => api.instanceResolve(target ?? {}).then(pick('instance')),
		// a sync api: its own answer; an async api: its job
		apiCall: (target, apiName, params, { secret } = {}) => api.apiCall({ target, api: apiName, params: params ?? {}, ...(secret ? { secret } : {}) }).then((result) => apiAnswerRead(result, apiName)),
		jobGet: (serviceId, jobId) => api.jobGet({ serviceId, jobId }).then(pick('job')),
		apiStream,
		// the module a template brings: what a registration said of where it is served
		moduleOfTemplateGet: (template) => (template?.module?.entryUrl && template.module.module ? { entryUrl: template.module.entryUrl, module: template.module.module } : null),
		channelClose: () => channel.close(),
	};
}

// an api answered to anybody, asked of the backend without a session (a visitor of a link that a
// service issued): no client, no credential, only where the backend is
function publicApiCall(config, serviceId, apiName, params, { fetchFn } = {}) {
	const problem = configProblemGet(config ?? {});
	if (problem) return Promise.resolve({ code: -1, message: problem, data: null });
	return publicCall(config.url, serviceId, apiName, params, { fetchFn });
}

export const serviceBackendSubsystem = { configProblemGet, clientCreate, publicApiCall };
