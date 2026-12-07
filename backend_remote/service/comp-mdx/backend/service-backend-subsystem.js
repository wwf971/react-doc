import { serviceApiCreate } from '../console/ServiceApi.js';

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
//   -> { statusGet, registryGet, instanceCreate, instanceUpdate, instanceEnableSet, instanceDelete,
//        instanceResolve, apiCall, jobGet }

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
const pick = (key) => (result) => (result.code === 0 && result.data && typeof result.data === 'object' && key in result.data ? { ...result, data: result.data[key] } : result);

// the answer of an async api is { job } at the subsystem, and the job itself at a desk: told from
// what a sync api answered by its one key and by the job naming this very api
function apiAnswerRead(result, apiName) {
	const job = result.data?.job;
	const isJob = result.code === 0 && job && typeof job === 'object' && typeof job.jobId === 'string' && job.api === apiName && Object.keys(result.data).length === 1;
	return isJob ? { ...result, data: job } : result;
}

export function clientCreate({ backend, credentialGet, clientInstanceIdGet, fetchFn }) {
	const api = serviceApiCreate({ url: backend?.config?.url, credentialGet, clientInstanceIdGet, fetchFn });
	return {
		statusGet: () => api.statusGet(),
		// { account, templateList, instanceList, infraList, status }: everything, in one answer
		registryGet: () => api.registryGet({}),
		instanceCreate: ({ templateId, templateName, name, description, config } = {}) => api.instanceCreate({ templateId, templateName, name, description, config }).then(pick('instance')),
		instanceUpdate: ({ serviceId, name, description, config } = {}) => api.instanceUpdate({ serviceId, name, description, config }).then(pick('instance')),
		instanceEnableSet: (serviceId, isEnabled) => api.instanceEnable({ serviceId, isEnabled: isEnabled === true }).then(pick('instance')),
		instanceDelete: (serviceId) => api.instanceDelete({ serviceId }),
		// the instance a call of a target goes to, as listed
		instanceResolve: (target) => api.instanceResolve(target ?? {}).then(pick('instance')),
		// a sync api: its own answer; an async api: its job
		apiCall: (target, apiName, params) => api.apiCall({ target, api: apiName, params: params ?? {} }).then((result) => apiAnswerRead(result, apiName)),
		jobGet: (serviceId, jobId) => api.jobGet({ serviceId, jobId }).then(pick('job')),
	};
}

export const serviceBackendSubsystem = { configProblemGet, clientCreate };
