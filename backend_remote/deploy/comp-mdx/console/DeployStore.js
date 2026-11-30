import { observable, runInAction } from 'mobx';
import { READ_LOADING, RemoteConsoleStore, storeObservableMake } from '../../../console/comp-mdx/kit/RemoteConsoleStore.js';
import { accessRuleListText } from '../../../console/comp-mdx/kit/remote-format.js';
import { deployApiCreate } from './DeployApi.js';
import { ACTION_LABEL_BY_KIND, audienceLabelGet, pinText, placeBuild, productStopReasonGet, viewLabelGet } from './deploy-format.js';

// The state of the console of one deployment service (doc/README.md). What every console of the
// remote backend keeps (what the service is, whether the session is served, the overview and its
// asking again, the writes, what is open over it) is the store of the kit below this one
// (remote-console: RemoteConsoleStore). Here: what a deployment service holds, what was read of
// one place (what the other two services hold, the check of a deployment, the check of a
// product, every build of one, every release of a target, the files of a folder of a bundle), and
// its writes.
//
//   overview        { account, environmentList, deploymentList, buildList, targetList, releaseList,
//                     productList, domainList, endpointList, addressList, actionList,
//                     actionOpenCount, workOpenCount }: everything of the account but the files of
//                     its bundles
//   workOpenCount   builds a builder has not ended yet. A build that waits for a builder, or is
//                   with one, is no action of the service: the overview is asked again while
//                   there is one, as while an action is open (isPollNeeded)
//   a read by stamp what was read of a thing is asked again once the overview says the thing is
//                   another one than when it was read (stampRead), and shown meanwhile
//   a write         one request, then the overview read again

const CONSUMER = { kind: 'component', id: 'remote-deploy.console', label: 'Deployment service console' };

// the methods a component calls while it draws: they only read (a place read once is asked for
// after the draw, never during it)
const READ_METHOD_LIST = [
	'environmentGet', 'deploymentGet', 'targetGet', 'domainGet', 'deploymentListOfEnvironment', 'buildListOfDeployment', 'releaseListOfTarget', 'buildGet',
	'isBuildFound', 'targetBusyReasonGet', 'systemReasonGet', 'domainReasonGet', 'sourceGet', 'checkGet', 'buildFileListGet', 'audienceLabelGet', 'limitGet',
	'stampRead', 'whoGet', 'productGet', 'targetListOfProduct', 'productCheckGet', 'productChangeReasonGet', 'productPlaceReasonGet', 'viewLabelGet',
	'mountListOf',
];

export class DeployStore extends RemoteConsoleStore {
	// GET /source/list, by the one key "all": { state, vault, code }
	sourceByKey = new Map();
	// the check of a deployment, by deploymentId: { state, check }
	checkById = new Map();
	// the check of a product, by productId: { state, stamp, check }
	productCheckById = new Map();
	// every build a deployment keeps, by deploymentId: { state, stamp, buildList }
	buildListById = new Map();
	// every release of a target, by targetId: { state, stamp, releaseList }
	releaseListById = new Map();
	// a build the overview does not list (an older one), by buildId: { state, build }
	buildById = new Map();
	// by `${buildId}|${path}`: { state, itemList }; a bundle never changes
	buildFileByKey = new Map();
	// what a deployment shows below its facts: who sees it, its portals, its check, its builds, where it is placed
	deploymentView = 'access';
	// what a build shows below its facts: its files, its notes, its history
	buildView = 'file';
	// what a product shows below its facts: its ways in, its parts, its targets, its check
	productView = 'gate';

	constructor() {
		super({ consumer: CONSUMER, apiCreate: deployApiCreate, metadataKey: 'remoteDeploy', actionLabelByKind: ACTION_LABEL_BY_KIND });
		storeObservableMake(this, DeployStore, {
			...Object.fromEntries(READ_METHOD_LIST.map((name) => [name, false])),
			sourceByKey: observable.shallow, checkById: observable.shallow, buildListById: observable.shallow, releaseListById: observable.shallow,
			buildById: observable.shallow, buildFileByKey: observable.shallow, productCheckById: observable.shallow,
		});
	}

	resourceClear() {
		this.sourceByKey.clear();
		this.checkById.clear();
		this.productCheckById.clear();
		this.buildListById.clear();
		this.releaseListById.clear();
		this.buildById.clear();
		this.buildFileByKey.clear();
	}

	// a build waiting for a builder or with one is no action, and still changes by itself; nor is an
	// upgrade of a product, which places once its builds are built
	get isPollNeeded() {
		return this.actionOpenCount > 0 || this.workOpenCount > 0 || this.productList.some((product) => product.upgrade?.status === 'building');
	}

	// an upgrade of a product that ended: "… is being upgraded" is no longer true; one that failed is
	// said, with why (its place says the rest)
	overviewApply(data, before) {
		for (const product of data.productList ?? []) {
			const statusBefore = (before?.productList ?? []).find((one) => one.productId === product.productId)?.upgrade?.status;
			const status = product.upgrade?.status;
			if (statusBefore !== 'building' || !status || status === 'building') continue;
			this.note = status === 'failed' ? { text: `The upgrade of ${product.name} failed: ${product.upgrade.message}`, isError: true } : { text: '', isError: false };
		}
	}

	actionResultPlaceGet(action) {
		const target = action.target ?? {};
		if (target.kind === 'build') return this.isBuildFound(target.id) ? placeBuild('build', target.id) : '';
		if (target.kind === 'target' && action.kind !== 'targetRemove') return this.targetGet(target.id) ? placeBuild('target', target.id) : '';
		if (target.kind === 'domain' || target.kind === 'address') return placeBuild('address');
		return '';
	}

	// ---------------------------------------------------------------- what it holds

	get workOpenCount() { return this.overview?.workOpenCount ?? 0; }
	get environmentList() { return this.overview?.environmentList ?? []; }
	get deploymentList() { return this.overview?.deploymentList ?? []; }
	get buildList() { return this.overview?.buildList ?? []; }
	get targetList() { return this.overview?.targetList ?? []; }
	get releaseList() { return this.overview?.releaseList ?? []; }
	get productList() { return this.overview?.productList ?? []; }
	get domainList() { return this.overview?.domainList ?? []; }
	get endpointList() { return this.overview?.endpointList ?? []; }
	get addressList() { return this.overview?.addressList ?? []; }
	// the names of the domains a name can be given below now
	get domainNameList() { return this.domainList.filter((domain) => domain.status === 'ready').map((domain) => domain.name); }
	get audienceList() { return this.service.data?.audienceList ?? []; }
	get isDomainOn() { return Boolean(this.service.data?.isDomainOn); }

	environmentGet(environmentId) { return this.environmentList.find((one) => one.environmentId === environmentId); }
	deploymentGet(deploymentId) { return this.deploymentList.find((one) => one.deploymentId === deploymentId); }
	targetGet(targetId) { return this.targetList.find((one) => one.targetId === targetId); }
	domainGet(domainId) { return this.domainList.find((one) => one.domainId === domainId); }
	productGet(productId) { return this.productList.find((one) => one.productId === productId); }
	// the targets made for a product, whether they show something yet or not
	targetListOfProduct(productId) { return this.targetList.filter((one) => one.product?.productId === productId); }
	deploymentListOfEnvironment(environmentId) { return this.deploymentList.filter((one) => one.environmentId === environmentId); }
	audienceLabelGet(id) { return audienceLabelGet(this.audienceList, id); }
	// who sees a target: the audience of the deployment it shows, or who holds the role of its product
	viewLabelGet(view) { return viewLabelGet(this.audienceList, view); }
	limitGet(name, valueDefault) { return Number(this.service.data?.limit?.[name]) || valueDefault; }

	// who did something, as a history says it: the account by its name, another by its id; a step
	// nobody of the account took (a builder ended a build) by `other`
	whoGet(actor, other = 'the service') {
		const account = this.overview?.account;
		if (!actor?.userId) return other;
		return actor.userId === account?.userId ? account.userName || actor.userId : actor.userId;
	}

	// why a target takes no release, withdrawal or removal now, in words ('' : it does)
	targetBusyReasonGet(target) {
		if (!target) return '';
		if (target.status === 'removing') return 'The target is being removed';
		const action = (target.actionIdActive ? this.actionGet(target.actionIdActive) : undefined) ?? this.actionOpenOf('target', target.targetId);
		if (!action && !target.actionIdActive) return '';
		return `An action is at work on this target${action ? ` (${this.actionLabelGet(action.kind).toLowerCase()})` : ''}`;
	}

	// why what every account shares is not changed by this one, in words ('' : it is): the access
	// rules of the service have a level for it (access.system of its status), and the account says
	// whether this session is served there (isSystemServed). The service decides again
	systemReasonGet() {
		if (this.overview?.account?.isSystemServed !== false) return '';
		const ruleText = accessRuleListText(this.service.data?.access?.system);
		return `It is shared by every account, so it asks for ${ruleText || 'a role of its own'}, which this session does not have`;
	}

	// why a product is not changed by this session, in words ('' : it is): a product lets other
	// accounts in, so every change of one asks for the level system of the access rules
	productChangeReasonGet() {
		if (this.overview?.account?.isSystemServed !== false) return '';
		const ruleText = accessRuleListText(this.service.data?.access?.system);
		return `A product lets other accounts in, so it asks for ${ruleText || 'a role of its own'}, which this session does not have`;
	}

	// why a product is not placed at a target of it now, in words ('' : it is)
	productPlaceReasonGet(product, target) {
		return this.targetBusyReasonGet(target) || productStopReasonGet(product);
	}

	// why no domain is attached or detached, and no name given, in words ('' : it is)
	domainReasonGet() {
		return this.isDomainOn ? '' : 'This backend attaches no domains: every address is a generated one';
	}

	// ------------------------------------------------------- read per place, once

	// what the vault service and the code service hold for the account: read once, and again when asked
	sourceGet() {
		const read = this.sourceByKey.get('all');
		if (!read) this.readLater('source', () => this.sourceRead());
		return read ?? READ_LOADING;
	}

	sourceRead() {
		return this.readInto(this.sourceByKey, 'all', () => this.api.sourceList({}), (data) => ({ vault: data.vault, code: data.code }));
	}

	// what the workspace of a deployment needs against what its environment provides
	checkGet(deploymentId) {
		const read = this.checkById.get(deploymentId);
		if (!read) this.readLater(`check|${deploymentId}`, () => this.checkRead(deploymentId));
		return read ?? READ_LOADING;
	}

	checkRead(deploymentId) {
		return this.readInto(this.checkById, deploymentId, () => this.api.deploymentCheck({ deploymentId }), (data) => ({ check: data.check }));
	}

	// what a release of a product would open, and what of it does not agree: read when its place
	// opens, and again once the product or a build of one of its parts is another one
	productCheckGet(productId) {
		const product = this.productGet(productId);
		const stamp = `${product?.timeUpdated ?? ''}|${(product?.partList ?? []).map((part) => `${part.deploymentId}:${part.buildReady?.buildId ?? ''}`).join(',')}`;
		return this.stampRead('productCheck', this.productCheckById, productId, stamp, () => this.api.productCheck({ productId }), (data) => ({ check: data.check }));
	}

	// asked again by its button: the sign-up policies of the backend change without the product changing
	productCheckRead(productId) {
		const stamp = this.productCheckById.get(productId)?.stamp;
		return this.readInto(this.productCheckById, productId, () => this.api.productCheck({ productId }), (data) => ({ check: data.check, stamp }));
	}

	// every build a deployment keeps, the newest first. The overview lists only the latest ones,
	// and says them as they are now: a build it lists is drawn from it
	buildListOfDeployment(deploymentId) {
		const latestList = this.buildList.filter((build) => build.deploymentId === deploymentId);
		const stamp = `${this.deploymentGet(deploymentId)?.buildLatest?.buildId ?? ''}|${latestList.map((build) => `${build.buildId}:${build.status}`).join(',')}`;
		const read = this.stampRead('buildList', this.buildListById, deploymentId, stamp, () => this.api.buildList({ deploymentId }), (data) => ({ buildList: data.buildList }));
		const latestById = new Map(latestList.map((build) => [build.buildId, build]));
		const buildList = (read.buildList ?? []).map((build) => latestById.get(build.buildId) ?? build);
		for (const build of latestList) if (!buildList.some((one) => one.buildId === build.buildId)) buildList.push(build);
		return { state: read.state, message: read.message, buildList: buildList.sort((a, b) => (a.timeCreated < b.timeCreated ? 1 : a.timeCreated > b.timeCreated ? -1 : 0)) };
	}

	// every release of a target, the latest first
	releaseListOfTarget(targetId) {
		const target = this.targetGet(targetId);
		const latestList = this.releaseList.filter((release) => release.targetId === targetId);
		const stamp = `${target?.release?.releaseId ?? ''}|${target?.status ?? ''}|${latestList.map((release) => `${release.releaseId}:${release.status}`).join(',')}`;
		const read = this.stampRead('releaseList', this.releaseListById, targetId, stamp, () => this.api.releaseList({ targetId }), (data) => ({ releaseList: data.releaseList }));
		const latestById = new Map(latestList.map((release) => [release.releaseId, release]));
		const releaseList = (read.releaseList ?? []).map((release) => latestById.get(release.releaseId) ?? release);
		for (const release of latestList) if (!releaseList.some((one) => one.releaseId === release.releaseId)) releaseList.push(release);
		return { state: read.state, message: read.message, releaseList: releaseList.sort((a, b) => (a.timeCreated < b.timeCreated ? 1 : a.timeCreated > b.timeCreated ? -1 : 0)) };
	}

	// one build: as the overview says it now, else as a list of its deployment read it, else asked for
	buildGet(buildId) {
		const latest = this.buildList.find((build) => build.buildId === buildId);
		if (latest) return { state: 'ready', build: latest };
		for (const read of this.buildListById.values()) {
			const build = read.buildList?.find((one) => one.buildId === buildId);
			if (build) return { state: 'ready', build };
		}
		const read = this.buildById.get(buildId);
		if (!read) this.readLater(`build|${buildId}`, () => this.readInto(this.buildById, buildId, () => this.api.buildGet({ buildId }), (data) => ({ build: data.build })));
		return read ?? READ_LOADING;
	}

	// whether a build is a place: one the service said it has no more is none
	isBuildFound(buildId) {
		return this.buildList.some((build) => build.buildId === buildId) || this.buildById.get(buildId)?.state !== 'error';
	}

	// the doc pages a deployment mounts, as far as they were read: by its check (with versionLast,
	// versionAt, versionPinned), else as the vault lists its workspace (names and aliases only). Reads nothing
	mountListOf(deploymentId) {
		const check = this.checkById.get(deploymentId)?.check;
		if (check?.source?.mountList) return check.source.mountList;
		const deployment = this.deploymentGet(deploymentId);
		const workspace = (this.sourceByKey.get('all')?.vault?.workspaceList ?? []).find((one) => one.vaultId === deployment?.source?.vaultId && one.workspaceId === deployment?.source?.workspaceId);
		return (workspace?.mountList ?? []).map((mount) => ({ alias: mount.alias, docPageId: mount.docPageId, name: mount.docPageName, isMain: mount.isMain }));
	}

	buildFileListGet(buildId, path) {
		const key = `${buildId}|${path}`;
		const read = this.buildFileByKey.get(key);
		if (!read) this.readLater(`buildFile|${key}`, () => this.readInto(this.buildFileByKey, key, () => this.api.buildFileList({ buildId, path }), (data) => ({ itemList: data.itemList })));
		return read ?? READ_LOADING;
	}

	// ------------------------------------------------------------------------ writes
	//
	// asked from a dialog or beside a field (isQuiet): whoever asked says what was refused

	environmentCreate() { return this.write(() => this.api.environmentCreate({})); }
	environmentMetaSet(environmentId, patch) { return this.write(() => this.api.environmentMetaSet({ environmentId, ...patch }), { isQuiet: true }); }
	environmentDelete(environmentId) { return this.write(() => this.api.environmentDelete({ environmentId }), { isQuiet: true }); }

	// the whole choice of libraries of an environment; revisionBase: the choice the page changed
	async environmentLibrarySet(environment, libraryList) {
		const result = await this.write(() => this.api.environmentLibrarySet({ environmentId: environment.environmentId, libraryList, revisionBase: environment.revision }), {
			done: `The libraries of ${environment.name} are set: a build made from now takes them.`,
		});
		// what a deployment naming it needs is checked against another choice now
		if (result.code === 0) runInAction(() => this.checkById.clear());
		return result;
	}

	// the templates whose instances are built under an environment: the whole list
	environmentOfferSet(environment, templateIdList) {
		return this.write(() => this.api.environmentOfferSet({ environmentId: environment.environmentId, templateList: templateIdList.map((templateId) => ({ templateId })) }), {
			done: templateIdList.length ? `${environment.name} is offered to the instances of ${templateIdList.length === 1 ? 'one template' : `${templateIdList.length} templates`}.` : `${environment.name} is offered to no template any more.`,
		});
	}

	deploymentCreate(args) { return this.write(() => this.api.deploymentCreate(args), { isQuiet: true }); }
	deploymentMetaSet(deploymentId, patch) { return this.write(() => this.api.deploymentMetaSet({ deploymentId, ...patch }), { isQuiet: true }); }
	deploymentDelete(deploymentId) { return this.write(() => this.api.deploymentDelete({ deploymentId }), { isQuiet: true }); }

	// a deployment of a workspace made of a template, put under the environment the owner of the
	// template offers to it
	async deploymentEnvironmentOfferedSet(deployment) {
		const result = await this.write(() => this.api.deploymentEnvironmentSet({ deploymentId: deployment.deploymentId, isOffered: true }), {
			done: `${deployment.name} is built under the environment offered to its workspace from the next build on.`,
		});
		if (result.code === 0) void this.checkRead(deployment.deploymentId);
		return result;
	}

	async deploymentEnvironmentSet(deployment, environmentId) {
		const result = await this.write(() => this.api.deploymentEnvironmentSet({ deploymentId: deployment.deploymentId, environmentId }), {
			done: `${deployment.name} is built under ${this.environmentGet(environmentId)?.name ?? 'the environment chosen'} from the next build on.`,
		});
		if (result.code === 0) void this.checkRead(deployment.deploymentId);
		return result;
	}

	// who sees what is placed: every target answers the new way within seconds, nothing is built or placed again
	deploymentAccessSet(deployment, view) {
		const placeCount = deployment.placeList?.length ?? 0;
		return this.write(() => this.api.deploymentAccessSet({ deploymentId: deployment.deploymentId, view }), {
			done: placeCount ? `Who sees ${deployment.name} is set. The ${placeCount === 1 ? 'target' : `${placeCount} targets`} it is placed at ${placeCount === 1 ? 'answers' : 'answer'} the new way within seconds.` : `Who sees ${deployment.name} is set. It holds wherever it is placed.`,
		});
	}

	// which portals a build shows: read when a build is made
	async deploymentPortalSet(deployment, portal) {
		const result = await this.write(() => this.api.deploymentPortalSet({ deploymentId: deployment.deploymentId, portal }), { done: `The portals of ${deployment.name} are set. It shows with the next build.` });
		if (result.code === 0) void this.checkRead(deployment.deploymentId);
		return result;
	}

	// which versions of its doc pages it builds. choice: live | latest | version (versionByDocPageId).
	// Shows with the next build: its check is read again, as it reads a doc page as the version named
	async deploymentVersionSet(deployment, choice, versionByDocPageId) {
		const args = choice === 'live' ? { mode: 'live' } : choice === 'latest' ? { mode: 'version', isLatest: true } : { mode: 'version', versionByDocPageId };
		const result = await this.write(() => this.api.deploymentVersionSet({ deploymentId: deployment.deploymentId, ...args }), { isQuiet: true });
		if (result.code === 0) {
			await this.checkRead(deployment.deploymentId);
			const after = this.deploymentGet(deployment.deploymentId) ?? result.data?.deployment;
			const text = pinText(after?.pin, this.mountListOf(deployment.deploymentId));
			this.noteSet(`${deployment.name} builds ${text.charAt(0).toLowerCase()}${text.slice(1)} from the next build on.`);
		}
		return result;
	}

	buildCreate(deployment) {
		return this.write(() => this.api.buildCreate({ deploymentId: deployment.deploymentId }), { done: `A build of ${deployment.name} is asked for: its source is read, then it waits for a builder.` });
	}

	buildCancel(build) { return this.write(() => this.api.buildCancel({ buildId: build.buildId }), { done: `The build of ${build.deploymentName} is canceled.` }); }

	async buildDelete(build) {
		const result = await this.write(() => this.api.buildDelete({ buildId: build.buildId }), { isQuiet: true });
		if (result.code === 0) runInAction(() => { this.buildListById.delete(build.deploymentId); this.buildById.delete(build.buildId); });
		return result;
	}

	// a part of a build saved by the browser: bundle (the default), source, log
	buildDownload(buildId, part = 'bundle') { return this.download(() => this.api.buildUrl({ buildId, part })); }

	targetCreate() { return this.write(() => this.api.targetCreate({})); }
	// a target of the type product: made for one product, which it shows and no other thing
	targetProductCreate(product) {
		return this.write(() => this.api.targetCreate({ targetType: 'product', productId: product.productId }), { done: `A target of ${product.name} is made, with an address of its own. Place puts the product there.` });
	}
	targetMetaSet(targetId, patch) { return this.write(() => this.api.targetMetaSet({ targetId, ...patch }), { isQuiet: true }); }
	targetDelete(targetId) { return this.write(() => this.api.targetDelete({ targetId }), { isQuiet: true, done: 'The target is being removed.' }); }

	// a build of a deployment placed at a target: the latest one that was built, or the one named
	releaseCreate({ deploymentId, targetId, buildId }) {
		const deployment = this.deploymentGet(deploymentId);
		const target = this.targetGet(targetId);
		return this.write(() => this.api.releaseCreate({ deploymentId, targetId, buildId }), { isQuiet: true, done: `${deployment?.name ?? 'The build'} is being placed at ${target?.name ?? 'the target'}.` });
	}

	// a product placed at a target made for it: every part, each at its latest build that was built
	releaseProductCreate(target) {
		return this.write(() => this.api.releaseCreate({ targetId: target.targetId }), { done: `${target.product?.name ?? 'The product'} is being placed at ${target.name}: every part, as one release.` });
	}

	releaseWithdraw(target) {
		return this.write(() => this.api.releaseWithdraw({ targetId: target.targetId }), { done: `${target.name} shows nothing from now. Its files are being removed.` });
	}

	domainAttach(name) { return this.write(() => this.api.domainAttach({ name }), { isQuiet: true, done: `${name} is being attached.` }); }
	domainDetach(domain) { return this.write(() => this.api.domainDetach({ domainId: domain.domainId }), { isQuiet: true, done: `${domain.name} is being detached.` }); }
	// endpoint: { kind: 'target', targetId } | { kind: 'system', endpointId }
	addressCreate(host, endpoint) { return this.write(() => this.api.addressCreate({ host, endpoint }), { isQuiet: true, done: `${host} is an address now.` }); }
	addressDelete(address) { return this.write(() => this.api.addressDelete({ addressId: address.addressId }), { isQuiet: true, done: `${address.host} is no address any more.` }); }

	// ---------------------------------------------------------------------- products
	//
	// every change of a product is one request that gives the whole of one aspect (its permission,
	// its parts, its entry, its ways in). isQuiet: asked from a dialog, which says a refusal itself

	productCreate() { return this.write(() => this.api.productCreate({})); }
	productMetaSet(productId, patch) { return this.write(() => this.api.productMetaSet({ productId, ...patch }), { isQuiet: true }); }
	productDelete(productId) { return this.write(() => this.api.productDelete({ productId }), { isQuiet: true }); }

	productPermissionSet(product, role, option = {}) {
		const placeCount = product.placeList?.length ?? 0;
		return this.write(() => this.api.productPermissionSet({ productId: product.productId, permission: { role } }), {
			...option,
			done: `${role ? `An account holding the role ${role} is let in to ${product.name}` : `Nobody but its owner is let in to ${product.name}`}.${placeCount ? ' Its targets answer the new way within seconds, and whoever was let in before is asked again.' : ''}`,
		});
	}

	// partList: [{ path, deploymentId }], the whole list. shown with the next release
	productPartSet(product, partList, option = {}) {
		return this.write(() => this.api.productPartSet({ productId: product.productId, partList }), { ...option, done: `The parts of ${product.name} are set. It shows with the next release: Place.` });
	}

	productEntrySet(product, portalId, option = {}) {
		return this.write(() => this.api.productEntrySet({ productId: product.productId, entry: { portalId } }), { ...option, done: `The entry of ${product.name} is set. Its address leads there at once, without a build.` });
	}

	// gateList: the whole list of ways in, one of them the default
	productGateSet(product, gateList, option = {}) {
		return this.write(() => this.api.productGateSet({ productId: product.productId, gateList }), { ...option, done: `The ways in of ${product.name} are set. Its targets answer them within seconds.` });
	}

	// the product brought to the latest versions: every part that names versions set to them and
	// built, then placed at every target that showed it. Its upgrade says how it goes
	productUpgrade(product) {
		return this.write(() => this.api.productUpgrade({ productId: product.productId }), {
			done: `${product.name} is being upgraded: every part that names versions is built at the latest ones, then placed where it was shown.`,
		});
	}

	productViewSet(view) { this.productView = view; }
	deploymentViewSet(view) { this.deploymentView = view; }
	buildViewSet(view) { this.buildView = view; }
}
