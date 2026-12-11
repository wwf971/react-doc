import { remoteApiCreate, remoteRouteMapBuild } from '../../../console/comp-mdx/kit/RemoteApi.js';

// The client of a backend service subsystem: every route of an account of the service contract
// (doc/remote-service-contract.md) as a call answering { code, message, data } and nothing else.
// How a request is sent (the credential, the zone, the client instance, what a platform answers
// itself) is the same for every service of the remote backend: the client core of the kit
// (remote-console: RemoteApi.js). Here: the routes of this contract, and the two calls a page of
// another package makes most (an api of an instance; an api answered to anybody).
//
//   serviceApiCreate({ url, credentialGet?, clientInstanceIdGet?, fetchFn? })
//     url                  the subsystem
//     credentialGet        () -> { code, message, data: { token } } of the auth layer; absent for a
//                          subsystem that asks for no account (auth.kind "none" in its status)
//     clientInstanceIdGet  () -> the id of this running page, sent where the subsystem takes it
//   serviceCall(api, target, apiName, params)
//     one api of an instance, as the account signed in. target: { serviceId } | { templateId } |
//     { templateName } | { infra: name }. a sync api: its own answer; an async api: { job }
//   publicCall(url, serviceId, apiName, params, { fetchFn }?)
//     one api answered to anybody (its callerKindList holds "public"), asked without an account:
//     what a page nobody signs in to calls (a viewer with a link)

export { CODE_NOT_ALLOWED, CODE_NOT_SIGNED_IN, CODE_UNREACHABLE, timeZoneTextGet } from '../../../console/comp-mdx/kit/RemoteApi.js';

// codes only the service contract has (remote-service-contract.md#request-rules)
export const CODE_NOT_READY = -4;
export const CODE_TIMEOUT = -6;

export const PUBLIC_CALL_ROUTE = '/public/api/call';

const ROUTE_BY_NAME = {
	registryGet: 'GET /registry',
	overviewGet: 'GET /overview',
	accountGet: 'GET /account',
	templateList: 'GET /template/list',
	templateGet: 'GET /template/get',
	templateOpenrpc: 'GET /template/openrpc',
	templateUseSet: 'POST /template/use/set',
	templateStateSet: 'POST /template/state/set',
	instanceList: 'GET /instance/list',
	instanceGet: 'GET /instance/get',
	instanceOpenrpc: 'GET /instance/openrpc',
	instanceResolve: 'GET /instance/resolve',
	instanceCreate: 'POST /instance/create',
	instanceUpdate: 'POST /instance/update',
	instanceEnable: 'POST /instance/enable',
	instanceDelete: 'POST /instance/delete',
	infraList: 'GET /infra/list',
	infraRoute: 'POST /infra/route',
	// { target, api, params, listen?: { channelId, callId }, secret? }
	apiCall: 'POST /api/call',
	jobGet: 'GET /job/get',
	channelOpen: 'POST /channel/open',
	actionGet: 'GET /action/get',
	actionList: 'GET /action/list',
};

export function serviceApiCreate(option) {
	const core = remoteApiCreate({ ...option, word: 'backend service subsystem' });
	return { url: core.url, statusGet: core.statusGet, ...remoteRouteMapBuild(core, ROUTE_BY_NAME) };
}

export function serviceCall(api, target, apiName, params) {
	return api.apiCall({ target, api: apiName, params: params ?? {} });
}

// asked without a credential and without a zone: nobody is signed in, and the api decides whom it
// answers from what it is handed. what a platform answers itself (a 429) is said by its status
export async function publicCall(url, serviceId, apiName, params, { fetchFn } = {}) {
	const send = fetchFn ?? ((...argList) => fetch(...argList));
	const target = `${String(url ?? '').replace(/\/+$/, '')}${PUBLIC_CALL_ROUTE}`;
	let response;
	try {
		response = await send(target, {
			method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({ serviceId, api: apiName, params: params ?? {} }),
		});
	} catch (error) {
		return { code: -9, message: `the backend service subsystem was not reached (${String(error?.message ?? error)})`, data: null };
	}
	const payload = await response.json().catch(() => undefined);
	if (!payload || typeof payload.code !== 'number') {
		if (response.status === 429) return { code: -10, message: 'the backend service subsystem is asked too often: wait a while', data: null };
		return { code: -1, message: `the backend service subsystem answered ${response.status} without a result`, data: null };
	}
	return { code: payload.code, message: String(payload.message ?? ''), data: payload.data ?? null };
}
