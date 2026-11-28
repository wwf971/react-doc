// The client of a code service: every route of the code contract (doc/remote-code-contract.md)
// as a call answering { code, message, data } and nothing else. It knows no backend: a service is a
// url, and a credential is whatever the auth layer of the page hands out for it.
//
//   codeApiCreate({ url, credentialGet?, clientInstanceIdGet? })
//     url                  the service
//     credentialGet        () -> { code, message, data: { token } } of the auth layer; absent for a
//                          service that asks for no account (auth.kind "none" in its status)
//     clientInstanceIdGet  () -> the id of this running page, sent where the service takes it
//
// What a platform answers before the service runs (a 401 of a gateway, a 429) has another shape: it
// is turned into this one here, by its http status, so nothing above sees a second shape.

export const CODE_UNREACHABLE = -9;
export const CODE_NOT_SIGNED_IN = -7;
export const CODE_NOT_ALLOWED = -8;

// the zone of the browser as a request names it: "+09". a zone of half an hour is told by its hours
export function timeZoneTextGet(date = new Date()) {
	const offsetMin = -date.getTimezoneOffset();
	const hour = Math.trunc(Math.abs(offsetMin) / 60);
	return `${offsetMin < 0 ? '-' : '+'}${String(hour).padStart(2, '0')}`;
}

function answerOfStatus(status) {
	if (status === 401) return { code: CODE_NOT_SIGNED_IN, message: 'the code service did not accept the session: sign in again', data: null };
	if (status === 403) return { code: CODE_NOT_ALLOWED, message: 'the code service refused the request', data: null };
	if (status === 429) return { code: -10, message: 'the code service is asked too often: wait a while', data: null };
	if (status === 413) return { code: -10, message: 'the request is larger than the code service takes', data: null };
	return { code: -1, message: `the code service answered ${status} without a result`, data: null };
}

export function codeApiCreate({ url, credentialGet, clientInstanceIdGet, fetchFn }) {
	const base = String(url ?? '').replace(/\/+$/, '');
	const send = fetchFn ?? ((...argList) => fetch(...argList));
	let statusPromise = null;

	const request = async (method, route, args = {}, { isPublic = false } = {}) => {
		const headerMap = {};
		if (!isPublic && credentialGet) {
			const credential = await credentialGet();
			if (credential.code !== 0) return { code: credential.code, message: credential.message, data: credential.data ?? null };
			headerMap.Authorization = `Bearer ${credential.data.token}`;
		}
		if (!isPublic && typeof clientInstanceIdGet === 'function') {
			// a header the cors of a service does not allow breaks every request: sent only where its status names it
			const status = await api.statusGet();
			const name = status.code === 0 ? status.data?.clientInstanceHeader : '';
			const id = name ? clientInstanceIdGet() : '';
			if (id) headerMap[name] = id;
		}
		let target = `${base}${route}`;
		const init = { method, headers: headerMap, cache: 'no-store' };
		if (method === 'GET') {
			const query = new URLSearchParams(Object.entries({ ...args, ...(isPublic ? {} : { timeZone: timeZoneTextGet() }) }).filter(([, value]) => value !== undefined && value !== null && value !== ''));
			if ([...query].length) target += `?${query}`;
		} else {
			headerMap['Content-Type'] = 'application/json';
			init.body = JSON.stringify({ ...args, timeZone: timeZoneTextGet() });
		}
		let response;
		try {
			response = await send(target, init);
		} catch (error) {
			return { code: CODE_UNREACHABLE, message: `the code service was not reached (${String(error?.message ?? error)})`, data: null };
		}
		const payload = await response.json().catch(() => undefined);
		if (!payload || typeof payload.code !== 'number') return answerOfStatus(response.status);
		return { code: payload.code, message: String(payload.message ?? ''), data: payload.data ?? null };
	};

	const get = (route) => (args) => request('GET', route, args);
	const post = (route) => (args) => request('POST', route, args);
	const api = {
		url: base,
		// what the service is; asked once, and again after a failure
		statusGet: () => {
			if (!statusPromise) {
				statusPromise = request('GET', '/status', {}, { isPublic: true }).then((result) => {
					if (result.code !== 0) statusPromise = null;
					return result;
				});
			}
			return statusPromise;
		},
		overviewGet: get('/overview'),
		repoAdd: post('/repo/add'),
		repoFetch: post('/repo/fetch'),
		repoMetaSet: post('/repo/meta/set'),
		repoDelete: post('/repo/delete'),
		repoUrl: post('/repo/url'),
		commitExtract: post('/commit/extract'),
		commitMetaSet: post('/commit/meta/set'),
		commitDelete: post('/commit/delete'),
		commitUrl: post('/commit/url'),
		commitFileList: get('/commit/file/list'),
		parseGet: get('/parse/get'),
		parseRun: post('/parse/run'),
		parseDelete: post('/parse/delete'),
		parseEntryList: get('/parse/entry/list'),
		libraryGet: get('/library/get'),
		libraryCreate: post('/library/create'),
		libraryMetaSet: post('/library/meta/set'),
		libraryImportSet: post('/library/import/set'),
		libraryDelete: post('/library/delete'),
		actionGet: get('/action/get'),
		actionList: get('/action/list'),
	};
	return api;
}
