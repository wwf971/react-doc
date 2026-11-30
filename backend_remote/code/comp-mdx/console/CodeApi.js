import { remoteApiCreate, remoteRouteMapBuild } from '../../../console/comp-mdx/kit/RemoteApi.js';

// The client of a code service: every route of the code contract (doc/remote-code-contract.md)
// as a call answering { code, message, data } and nothing else. How a request is sent (the
// credential, the zone, the client instance, what a platform answers itself) is the same for every
// service of the remote backend: the client core of the kit (remote-console: RemoteApi.js). Here:
// the routes of this contract.
//
//   codeApiCreate({ url, credentialGet?, clientInstanceIdGet?, fetchFn? })
//     url                  the service
//     credentialGet        () -> { code, message, data: { token } } of the auth layer; absent for a
//                          service that asks for no account (auth.kind "none" in its status)
//     clientInstanceIdGet  () -> the id of this running page, sent where the service takes it

export { CODE_NOT_ALLOWED, CODE_NOT_SIGNED_IN, CODE_UNREACHABLE, timeZoneTextGet } from '../../../console/comp-mdx/kit/RemoteApi.js';

const ROUTE_BY_NAME = {
	overviewGet: 'GET /overview',
	repoAdd: 'POST /repo/add',
	repoFetch: 'POST /repo/fetch',
	repoMetaSet: 'POST /repo/meta/set',
	repoDelete: 'POST /repo/delete',
	repoUrl: 'POST /repo/url',
	commitExtract: 'POST /commit/extract',
	commitMetaSet: 'POST /commit/meta/set',
	commitDelete: 'POST /commit/delete',
	commitUrl: 'POST /commit/url',
	commitFileList: 'GET /commit/file/list',
	parseGet: 'GET /parse/get',
	parseRun: 'POST /parse/run',
	parseDelete: 'POST /parse/delete',
	parseEntryList: 'GET /parse/entry/list',
	libraryGet: 'GET /library/get',
	libraryCreate: 'POST /library/create',
	libraryMetaSet: 'POST /library/meta/set',
	libraryImportSet: 'POST /library/import/set',
	libraryDelete: 'POST /library/delete',
	actionGet: 'GET /action/get',
	actionList: 'GET /action/list',
};

export function codeApiCreate(option) {
	const core = remoteApiCreate({ ...option, word: 'code service' });
	return { url: core.url, statusGet: core.statusGet, ...remoteRouteMapBuild(core, ROUTE_BY_NAME) };
}
