import { remoteApiCreate, remoteRouteMapBuild } from '../../../console/comp-mdx/kit/RemoteApi.js';

// The client of a deployment service: every route of the deployment contract
// (doc/remote-deploy-contract.md) a page asks, as a call answering { code, message, data } and
// nothing else. How a request is sent (the credential, the zone, the client instance, what a
// platform answers itself) is the same for every service of the remote backend: the client core
// of the kit (remote-console: RemoteApi.js). Here: the routes of this contract, and the one route
// anybody is answered (the way in of a target asks who it is for before anybody is signed in).
//
//   deployApiCreate({ url, credentialGet?, clientInstanceIdGet?, fetchFn? })
//     url                  the service
//     credentialGet        () -> { code, message, data: { token } } of the auth layer; absent for a
//                          service that asks for no account (auth.kind "none" in its status)
//     clientInstanceIdGet  () -> the id of this running page, sent where the service takes it
//
// The routes of the maintenance door (/maintain/*: a builder, the edge written again) are not
// here: a page is not answered them.

export { CODE_NOT_ALLOWED, CODE_NOT_SIGNED_IN, CODE_UNREACHABLE } from '../../../console/comp-mdx/kit/RemoteApi.js';

const ROUTE_BY_NAME = {
	accountGet: 'GET /account',
	overviewGet: 'GET /overview',
	// what the other two services hold, read by the service as the account that asks
	sourceList: 'GET /source/list',
	environmentList: 'GET /environment/list',
	environmentGet: 'GET /environment/get',
	environmentCreate: 'POST /environment/create',
	environmentMetaSet: 'POST /environment/meta/set',
	environmentLibrarySet: 'POST /environment/library/set',
	environmentOfferSet: 'POST /environment/offer/set',
	environmentDelete: 'POST /environment/delete',
	deploymentList: 'GET /deployment/list',
	deploymentGet: 'GET /deployment/get',
	deploymentCreate: 'POST /deployment/create',
	deploymentMetaSet: 'POST /deployment/meta/set',
	deploymentEnvironmentSet: 'POST /deployment/environment/set',
	deploymentAccessSet: 'POST /deployment/access/set',
	deploymentPortalSet: 'POST /deployment/portal/set',
	// which versions of its doc pages it builds: { deploymentId, mode: live | version, versionByDocPageId? | isLatest? }
	deploymentVersionSet: 'POST /deployment/version/set',
	deploymentCheck: 'GET /deployment/check',
	deploymentDelete: 'POST /deployment/delete',
	buildList: 'GET /build/list',
	buildGet: 'GET /build/get',
	buildCreate: 'POST /build/create',
	buildCancel: 'POST /build/cancel',
	buildDelete: 'POST /build/delete',
	buildUrl: 'POST /build/url',
	buildFileList: 'GET /build/file/list',
	targetList: 'GET /target/list',
	targetGet: 'GET /target/get',
	// { name? }: a target of one deployment; { targetType: 'product', productId }: a target of a product
	targetCreate: 'POST /target/create',
	targetMetaSet: 'POST /target/meta/set',
	targetDelete: 'POST /target/delete',
	releaseList: 'GET /release/list',
	// { deploymentId, targetId, buildId? }; a target of a product is asked for by itself: { targetId }
	releaseCreate: 'POST /release/create',
	releaseWithdraw: 'POST /release/withdraw',
	// products: deployments placed as one application for other people. every change asks for the
	// level system of the access rules
	productList: 'GET /product/list',
	productGet: 'GET /product/get',
	productCreate: 'POST /product/create',
	productMetaSet: 'POST /product/meta/set',
	productPermissionSet: 'POST /product/permission/set',
	productPartSet: 'POST /product/part/set',
	productEntrySet: 'POST /product/entry/set',
	productGateSet: 'POST /product/gate/set',
	productCheck: 'GET /product/check',
	productDelete: 'POST /product/delete',
	// every part that names versions set to the latest ones, built, then placed where it was shown
	productUpgrade: 'POST /product/upgrade',
	domainAttach: 'POST /domain/attach',
	domainDetach: 'POST /domain/detach',
	addressCreate: 'POST /address/create',
	addressDelete: 'POST /address/delete',
	// the way in of a target: any account of the identity provider is answered it
	gateEnter: 'POST /gate/enter',
	actionGet: 'GET /action/get',
	actionList: 'GET /action/list',
	actionClear: 'POST /action/clear',
};

export function deployApiCreate(option) {
	const core = remoteApiCreate({ ...option, word: 'deployment service' });
	return {
		url: core.url,
		statusGet: core.statusGet,
		...remoteRouteMapBuild(core, ROUTE_BY_NAME),
		// what is at the address of a target, and who it is for: anybody is answered, so nothing of
		// a session is sent, and nobody has to be signed in to ask
		// key: the key of the target, or host: a name given to it (a way in whose address has no
		// key); gate: at a product, the way in asked for by its word
		gateInfo: ({ key = '', host = '', gate = '' }) => core.request('GET', '/gate/info', { ...(key ? { key } : { host }), ...(gate ? { gate } : {}) }, { isPublic: true }),
		// the way in of a target for whoever holds a link of an account (../../../account-link/doc/README.md):
		// anybody is answered, the token of the link is what lets in, so nothing of a session is sent.
		// answers what gateEnter answers; -7 with data.reason for a link that works no more, -8
		// notInAudience for a link of an account the target does not let in
		gateLinkEnter: ({ key, token }) => core.request('POST', '/gate/link/enter', { key, token }, { isPublic: true }),
	};
}
