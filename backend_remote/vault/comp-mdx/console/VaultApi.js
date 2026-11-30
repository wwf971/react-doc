import { KEY_ROUTE_BY_NAME, remoteApiCreate, remoteRouteMapBuild } from '../../../console/comp-mdx/kit/RemoteApi.js';

// The client of a vault service: every route of the vault contract (doc/remote-vault-contract.md)
// a page asks, as a call answering { code, message, data } and nothing else. How a request is sent
// (the credential, the zone, the client instance, what a platform answers itself) is the same for
// every service of the remote backend: the client core of the kit (remote-console: RemoteApi.js).
// Here: the routes of this contract, and how bytes are sent to the address an upload was given.
//
//   vaultApiCreate({ url, credentialGet?, clientInstanceIdGet?, fetchFn? })
//     url                  the service
//     credentialGet        () -> { code, message, data: { token } } of the auth layer; absent for a
//                          service that asks for no account (auth.kind "none" in its status)
//     clientInstanceIdGet  () -> the id of this running page, sent where the service takes it
//
// The routes of the maintenance door (/maintain/*) are not here: a page is not answered them.

export { CODE_NOT_ALLOWED, CODE_NOT_SIGNED_IN, CODE_UNREACHABLE } from '../../../console/comp-mdx/kit/RemoteApi.js';

const ROUTE_BY_NAME = {
	overviewGet: 'GET /overview',
	vaultCreate: 'POST /vault/create',
	vaultMetaSet: 'POST /vault/meta/set',
	vaultDelete: 'POST /vault/delete',
	docPageCreate: 'POST /doc-page/create',
	docPageMetaSet: 'POST /doc-page/meta/set',
	docPageStateSet: 'POST /doc-page/state/set',
	docPageDelete: 'POST /doc-page/delete',
	workspaceCreate: 'POST /workspace/create',
	workspaceMetaSet: 'POST /workspace/meta/set',
	workspaceMountSet: 'POST /workspace/mount/set',
	workspaceDelete: 'POST /workspace/delete',
	fileList: 'GET /file/list',
	fileGet: 'GET /file/get',
	fileRead: 'POST /file/read',
	fileUrl: 'POST /file/url',
	fileChange: 'POST /file/change',
	fileImport: 'POST /file/import',
	uploadBegin: 'POST /upload/begin',
	modelGet: 'GET /model/get',
	modelItemList: 'GET /model/item/list',
	snapshotCreate: 'POST /snapshot/create',
	snapshotRestore: 'POST /snapshot/restore',
	snapshotMetaSet: 'POST /snapshot/meta/set',
	snapshotDelete: 'POST /snapshot/delete',
	snapshotUrl: 'POST /snapshot/url',
	snapshotFileList: 'GET /snapshot/file/list',
	// the versions of a doc page: its files frozen, numbered 1, 2, 3 by the doc page, never rewritten.
	// a push (POST /version/push) is the command line's, with a key: no page sends one
	versionList: 'GET /version/list',
	versionGet: 'GET /version/get',
	// { vaultId, docPageId, note? }: what it holds now frozen as its next version, by an action
	versionCreate: 'POST /version/create',
	versionMetaSet: 'POST /version/meta/set',
	versionDelete: 'POST /version/delete',
	versionUrl: 'POST /version/url',
	versionFileList: 'GET /version/file/list',
	// the keys of the account: what lets a program push versions without a session
	...KEY_ROUTE_BY_NAME,
	templateList: 'GET /template/list',
	templateGet: 'GET /template/get',
	templateCheck: 'GET /template/check',
	templateCreate: 'POST /template/create',
	templateVersionCreate: 'POST /template/version/create',
	templateMetaSet: 'POST /template/meta/set',
	templateAccessSet: 'POST /template/access/set',
	templateDelete: 'POST /template/delete',
	templateInstantiate: 'POST /template/instantiate',
	instanceList: 'GET /instance/list',
	actionGet: 'GET /action/get',
	actionList: 'GET /action/list',
	actionClear: 'POST /action/clear',
};

export function vaultApiCreate(option) {
	const core = remoteApiCreate({ ...option, word: 'vault service' });
	const send = option.fetchFn ?? ((...argList) => fetch(...argList));
	const api = {
		url: core.url,
		statusGet: core.statusGet,
		...remoteRouteMapBuild(core, ROUTE_BY_NAME),

		// bytes sent as the contract says: an address asked for (upload/begin), then the bytes put to
		// it with the method and the headers it names. answers { code, message, data: { uploadId } };
		// what was sent is then named by its uploadId (a write of file/change, file/import). the
		// address is not the service: it takes no credential, and answers no { code, message, data }
		uploadSend: async (body, contentType) => {
			const type = contentType || body.type || 'application/octet-stream';
			const begun = await api.uploadBegin({ size: body.size, contentType: type });
			if (begun.code !== 0) return begun;
			let response;
			try {
				response = await send(begun.data.url, { method: begun.data.method, headers: begun.data.headerMap, body });
			} catch (error) {
				return { code: -9, message: `the upload was not sent (${String(error?.message ?? error)})`, data: null };
			}
			if (response.status < 200 || response.status >= 300) return { code: -1, message: `the upload was refused (${response.status})`, data: null };
			return { code: 0, message: '', data: { uploadId: begun.data.uploadId } };
		},
	};
	return api;
}
