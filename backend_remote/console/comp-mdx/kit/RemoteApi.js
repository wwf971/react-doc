// The client of a service of the remote backend (../../../README.md): one request of a contract
// as a call answering { code, message, data } and nothing else. Every contract asks the same way
// (a route without a variable part, GET with a query or POST with a json body, a bearer credential,
// the zone of the reader, the client instance where the service takes it), so the way is written
// once, and the client of one contract is a map of its routes over it (CodeApi.js, VaultApi.js).
// It knows no backend: a service is a url, and a credential is whatever the auth layer of the page
// hands out for it.
//
//   remoteApiCreate({ url, credentialGet?, clientInstanceIdGet?, fetchFn?, word?, levelRefusalTake? })
//     url                  the service
//     credentialGet        () -> { code, message, data: { token, tokenType?, pathPrefix? } } of the auth
//                          layer; absent for a service that asks for no account (auth.kind "none" in
//                          its status). a credential says how its request is sent: "{tokenType} {token}"
//                          (Bearer when it says none) to {url}{pathPrefix}{route}. so the credential of
//                          a link ("Link", "/l": ../../../account-link/doc/README.md) asks a service at
//                          its link door, and one that opens no such door has no such path: a service
//                          whose status says so (link.isLinkDoorOn false) is not asked with one at all
//                          (-8 linkDoorOff)
//     clientInstanceIdGet  () -> the id of this running page, sent where the service takes it
//     word                 the service in a message ("code service")
//     levelRefusalTake     (result) -> Promise<boolean>: a request refused with a reason (-7, -8) handed on,
//                          true when the session now passes what was asked (a second code, a way it began:
//                          the auth layer's levelRefusalTake, react-doc main/doc_page_impl_auth.md
//                          #a-second-factor-asked-of-a-session); the request is then sent once more
//   -> { url, request(method, route, args, { isPublic }), get(route), post(route), statusGet() }
//
// What a platform answers before the service runs (a 401 of a gateway, a 429) has another shape: it
// is turned into this one here, by its http status, so nothing above sees a second shape.

// the keys of a service (../../../key/doc/README.md): what lets a program (the command line of
// react-doc, a job of a ci) ask some routes of the service as the account, without a session. The
// frame of every service answers them the same way; a service that gives keys spreads these into
// the map of its routes. Its status says whether it gives any (key: { isKeyDoorOn, permissionList })
export const KEY_ROUTE_BY_NAME = {
	keyList: 'GET /key/list',
	// { name?, grantList: [{ permission, ...scope }], expireDay? } -> { key, token }: the token once
	keyCreate: 'POST /key/create',
	keyRevoke: 'POST /key/revoke',
};

export const CODE_UNREACHABLE = -9;
export const CODE_NOT_SIGNED_IN = -7;
export const CODE_NOT_ALLOWED = -8;

// the zone of the browser as a request names it: "+09". a zone of half an hour is told by its hours
export function timeZoneTextGet(date = new Date()) {
	const offsetMin = -date.getTimezoneOffset();
	const hour = Math.trunc(Math.abs(offsetMin) / 60);
	return `${offsetMin < 0 ? '-' : '+'}${String(hour).padStart(2, '0')}`;
}

function answerOfStatus(status, word) {
	if (status === 401) return { code: CODE_NOT_SIGNED_IN, message: `the ${word} did not accept the session: sign in again`, data: null };
	if (status === 403) return { code: CODE_NOT_ALLOWED, message: `the ${word} refused the request`, data: null };
	if (status === 429) return { code: -10, message: `the ${word} is asked too often: wait a while`, data: null };
	if (status === 413) return { code: -10, message: `the request is larger than the ${word} takes`, data: null };
	return { code: -1, message: `the ${word} answered ${status} without a result`, data: null };
}

export function remoteApiCreate({ url, credentialGet, clientInstanceIdGet, fetchFn, word = 'service', levelRefusalTake }) {
	const base = String(url ?? '').replace(/\/+$/, '');
	const send = fetchFn ?? ((...argList) => fetch(...argList));
	let statusPromise = null;

	const request = async (method, route, args = {}, { isPublic = false } = {}) => {
		const headerMap = {};
		// where the credential says its requests go, below the address of the service ('': the routes themselves)
		let pathPrefix = '';
		// what the service says of itself decides what a request carries (asked once, kept)
		const status = !isPublic && (credentialGet || typeof clientInstanceIdGet === 'function') ? await api.statusGet() : undefined;
		// a service that signs nobody in (auth.kind "none") takes requests without a credential: none is
		// asked for, whoever the page could sign in
		if (!isPublic && credentialGet && !(status?.code === 0 && status.data?.auth?.kind === 'none')) {
			const credential = await credentialGet();
			if (credential.code !== 0) return { code: credential.code, message: credential.message, data: credential.data ?? null };
			headerMap.Authorization = `${credential.data.tokenType || 'Bearer'} ${credential.data.token}`;
			pathPrefix = String(credential.data.pathPrefix ?? '');
			// a service that says it opens no door for links is not sent the token of one
			if (pathPrefix && status?.code === 0 && status.data?.link?.isLinkDoorOn === false) {
				return { code: CODE_NOT_ALLOWED, message: `the ${word} takes no links`, data: { reason: 'linkDoorOff' } };
			}
		}
		if (!isPublic && typeof clientInstanceIdGet === 'function') {
			// a header the cors of a service does not allow breaks every request: sent only where its status names it
			const name = status?.code === 0 ? status.data?.clientInstanceHeader : '';
			const id = name ? clientInstanceIdGet() : '';
			if (id) headerMap[name] = id;
		}
		let target = `${base}${pathPrefix}${route}`;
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
			return { code: CODE_UNREACHABLE, message: `the ${word} was not reached (${String(error?.message ?? error)})`, data: null };
		}
		const payload = await response.json().catch(() => undefined);
		if (!payload || typeof payload.code !== 'number') return answerOfStatus(response.status, word);
		return { code: payload.code, message: String(payload.message ?? ''), data: payload.data ?? null };
	};

	// a request refused for what it asks of the session (a second code, a way it began) is handed to
	// whoever can have it passed, and sent once more when it was: a refused request did nothing. which
	// refusals those are is theirs to say (a link is never stepped up: answered false)
	const requestStepped = async (method, route, args = {}, option = {}) => {
		const result = await request(method, route, args, option);
		if (option.isPublic || typeof levelRefusalTake !== 'function') return result;
		if ((result.code !== CODE_NOT_SIGNED_IN && result.code !== CODE_NOT_ALLOWED) || !result.data?.reason) return result;
		return (await levelRefusalTake(result)) ? request(method, route, args, option) : result;
	};

	const api = {
		url: base,
		request: requestStepped,
		get: (route) => (args) => requestStepped('GET', route, args),
		post: (route) => (args) => requestStepped('POST', route, args),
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
	};
	return api;
}

// the routes of a contract as calls: { name: 'GET /route' | 'POST /route' } over a client core
export function remoteRouteMapBuild(core, routeByName) {
	return Object.fromEntries(Object.entries(routeByName).map(([name, text]) => {
		const [method, route] = text.split(' ');
		return [name, method === 'GET' ? core.get(route) : core.post(route)];
	}));
}
