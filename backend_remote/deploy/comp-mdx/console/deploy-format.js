// How the console says the things of a deployment service: its sections, the words of its states
// and actions, who sees a deployment, a name below a domain, the lanes of its top place, a product
// (its ways in, its parts, what its check says), and what the way in of a target does with its address. Pure, so it is tested without a page
// (deploy-format.test.js). What every console says the same way (a size, a count, a duration, a
// place) is the kit's (remote-console: remote-format.js), handed on here.
import { countText } from '../../../console/comp-mdx/kit/remote-format.js';

export { countText, durationText, placeBuild, placeRead, sizeText } from '../../../console/comp-mdx/kit/remote-format.js';

// the sections of the console, in the order its top lists them
//   isFlat   a place of its own, with no thing below it
export const SECTION_LIST = [
	{ id: 'deployment', label: 'Deployments', one: 'deployment', many: 'deployments' },
	{ id: 'product', label: 'Products', one: 'product', many: 'products' },
	{ id: 'environment', label: 'Environments', one: 'environment', many: 'environments' },
	{ id: 'target', label: 'Targets', one: 'target', many: 'targets' },
	{ id: 'build', label: 'Builds', one: 'build', many: 'builds' },
	{ id: 'address', label: 'Addresses', one: 'address', many: 'addresses', isFlat: true },
	{ id: 'action', label: 'Actions', one: 'action', many: 'actions', isFlat: true },
];
export const SECTION_BY_ID = Object.fromEntries(SECTION_LIST.map((section) => [section.id, section]));

export const ACTION_LABEL_BY_KIND = {
	buildSource: 'Read the source of a build',
	releasePlace: 'Place a build',
	releaseRemove: 'Withdraw',
	targetRemove: 'Remove a target',
	domainAttach: 'Attach a domain',
	domainDetach: 'Detach a domain',
	addressPlace: 'Give an address',
	addressRemove: 'Remove an address',
};

// ------------------------------------------------------------------------------ states
//
// the states of the contract, each with the tone its badge is drawn in (ok, busy, error, plain)

//   who   who has the build now, while it is not ended
export const BUILD_STATE_BY_ID = {
	sourcing: { tone: 'busy', who: 'the service reads its source' },
	queued: { tone: 'busy', who: 'waiting for a builder' },
	building: { tone: 'busy', who: 'with a builder' },
	built: { tone: 'ok', who: '' },
	failed: { tone: 'error', who: '' },
	canceled: { tone: 'plain', who: '' },
};
export const RELEASE_TONE_BY_ID = { placing: 'busy', live: 'ok', replaced: 'plain', withdrawn: 'plain', failed: 'error' };
export const DOMAIN_TONE_BY_ID = { attaching: 'busy', ready: 'ok', failed: 'error', detaching: 'busy' };
export const ADDRESS_TONE_BY_ID = { placing: 'busy', live: 'ok', failed: 'error', removing: 'busy' };
// what a workspace needs, against what its environment provides
export const NEED_STATE_BY_ID = {
	found: { tone: 'ok', says: 'A library of the environment declares it.' },
	missing: { tone: 'error', says: 'The environment has a library of that type, and it does not declare it.' },
	unknown: { tone: 'plain', says: 'The environment has no library of that type, so the builder decides.' },
};

// a build a builder has not ended yet: the console asks again by itself meanwhile
export function buildIsOpen(build) {
	return ['sourcing', 'queued', 'building'].includes(build?.status);
}

// who has a build: what it waits for while it is open, then the builder that made it
export function buildWhoText(build) {
	const who = BUILD_STATE_BY_ID[build?.status]?.who ?? '';
	if (build?.status === 'building' && build.builder?.name) return `with the builder ${build.builder.name}`;
	return who || build?.builder?.name || '';
}

// "@wwf971/react-doc 0.1.0 at 7ddbff8745": what a builder built with
export function toolchainText(toolchain) {
	if (!toolchain?.name) return '';
	return `${toolchain.name}${toolchain.version ? ` ${toolchain.version}` : ''}${toolchain.commit ? ` at ${String(toolchain.commit).slice(0, 10)}` : ''}`;
}

// ----------------------------------------------------------------------------- who sees
//
// two questions, kept apart (doc/remote-deploy-contract.md#who-sees-it-who-edits-it): who sees
// what is placed (access.view), and who changes what is shown there (access.edit)

// what an audience means, in one line, as the contract says it
export const AUDIENCE_SAYS_BY_ID = {
	public: 'Anybody with the address sees it, without signing in.',
	account: 'Anybody signed in to the identity provider of the backend sees it.',
	member: 'An account signed in that is listed sees it: by its user name, its email, its user id, or a role it holds.',
	owner: 'Only the account that holds the deployment sees it, signed in.',
	// a target that shows a product: no audience a deployment chooses, the product says it
	permission: 'An account signed in that holds the role of the product sees it, and the account that holds the product.',
};

// the audience a target of a product has: said by the product, so no status lists it among the
// audiences a deployment chooses
export const AUDIENCE_PERMISSION = 'permission';
const AUDIENCE_LABEL_OWN_BY_ID = { [AUDIENCE_PERMISSION]: 'The accounts that hold its permission' };

export function audienceLabelGet(audienceList, id) {
	return (audienceList ?? []).find((one) => one.id === id)?.label ?? AUDIENCE_LABEL_OWN_BY_ID[id] ?? String(id ?? '');
}

// who sees a target, from its view ({ audience, role? }): the audience of the deployment it
// shows, or, for a target of a product, who holds the role the product names
export function viewLabelGet(audienceList, view) {
	if (view?.audience !== AUDIENCE_PERMISSION) return audienceLabelGet(audienceList, view?.audience);
	return view.role ? `Who holds ${view.role}` : 'Only its owner (no role)';
}

// who edits at a target: the one value there is says nobody
export const EDIT_AUDIENCE_LABEL_BY_ID = { none: 'Nobody' };

export function editAudienceLabelGet(id) {
	return EDIT_AUDIENCE_LABEL_BY_ID[id] ?? String(id ?? '');
}

// why a member or a role is not added to its list: the kit's (every audience is listed the same way)
export { nameProblemGet as memberProblemGet } from '../../../console/comp-mdx/kit/remote-format.js';

// ------------------------------------------------------------------------------ portals

// what a deployment says of its portals, shortly
export function portalSummaryText(portal, portalModeList = []) {
	if (portal?.mode !== 'listed') return portalModeList.find((one) => one.id === 'all')?.label ?? 'Every portal';
	return `${countText((portal.shownList ?? []).length, 'portal', 'portals')} chosen`;
}

// what a portal is of: the documents of a doc page, or an object of one
export function portalOfText(portal) {
	if (portal.kind === 'doc') return `the documents of the doc page ${portal.alias}`;
	if (portal.kind === 'object') return `the object ${portal.objectName || portal.objectId}${portal.typeId ? ` (${portal.typeId})` : ''} of the doc page ${portal.alias}`;
	return portal.portalId;
}

// the rows of the check list: the portals the check knows, then the ids the deployment lists that
// the workspace no longer has (so they can be taken out)
export function portalRowListBuild(portal, portalList) {
	const known = portalList ?? [];
	const shownSet = new Set(portal?.shownList ?? []);
	const isAll = portal?.mode !== 'listed';
	return [
		...known.map((one) => ({ portalId: one.portalId, label: one.label, of: portalOfText(one), isShown: isAll || shownSet.has(one.portalId), isKnown: true })),
		...[...shownSet].filter((id) => !known.some((one) => one.portalId === id)).map((id) => ({ portalId: id, label: id, of: 'the workspace has no such portal now', isShown: !isAll, isKnown: false })),
	];
}

// the portal setting after one portal is shown or hidden; a hidden portal the address opened no
// longer is the one it opens
export function portalShownSet(portal, portalId, isShown) {
	const shownList = (portal.shownList ?? []).filter((id) => id !== portalId);
	if (isShown) shownList.push(portalId);
	return { ...portal, shownList, defaultId: !isShown && portal.defaultId === portalId ? '' : portal.defaultId };
}

// ----------------------------------------------------------------------------- libraries

// the types of libraries of the code service, as a slot of an environment names them
const LIBRARY_TYPE_LABEL_BY_ID = {
	package: 'Packages', 'doc-page': 'Doc pages', 'comp-mdx': 'Components', type: 'Types',
	'auth-kind': 'Auth kinds', 'asset-storage-type': 'Storage types', 'service-template': 'Service templates',
};

export function libraryTypeLabelGet(libraryType) {
	return LIBRARY_TYPE_LABEL_BY_ID[libraryType] ?? String(libraryType ?? '');
}

// the slots of an environment, one per library type: the types the environment has a library of,
// then those the code service exposes a library of. each with what it holds and what can be chosen
export function librarySlotListBuild(environment, libraryExposedList) {
	const chosenList = environment?.libraryList ?? [];
	const exposedList = libraryExposedList ?? [];
	const typeList = [...new Set([...chosenList, ...exposedList].map((one) => one.libraryType))];
	return typeList.map((libraryType) => {
		const chosen = chosenList.find((one) => one.libraryType === libraryType) ?? null;
		const choiceList = exposedList.filter((one) => one.libraryType === libraryType);
		const exposed = chosen ? choiceList.find((one) => one.libraryId === chosen.libraryId) : undefined;
		return {
			libraryType, label: libraryTypeLabelGet(libraryType), chosen, choiceList,
			// the library chosen is no longer exposed (or gone); a newer revision of it exists
			isGone: Boolean(chosen) && !exposed,
			revisionLatest: exposed && exposed.revision !== chosen.revision ? exposed.revision : 0,
		};
	});
}

// the whole choice of an environment after one slot is set (library: null takes it out; without
// a revision the service takes it at the one it has now)
export function libraryChoiceSet(environment, libraryType, library) {
	const keptList = (environment?.libraryList ?? []).filter((one) => one.libraryType !== libraryType).map((one) => ({ libraryId: one.libraryId, revision: one.revision }));
	return library ? [...keptList, { libraryId: library.libraryId }] : keptList;
}

export function libraryListText(libraryList) {
	return (libraryList ?? []).length ? libraryList.map((one) => one.libraryName).join(', ') : "the builder's own";
}

// ----------------------------------------------------------------------------- addresses

// an address as a person reads it in a tight place: without its scheme and the slash at its end
export function urlShortText(url) {
	return String(url ?? '').replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/\/$/, '');
}

// a name below a domain from what a person typed: "docs" below example.dev is docs.example.dev;
// a whole name typed ("docs.example.dev") is taken as it is
export function hostBuild(typed, domainName) {
	const text = String(typed ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/\.+$/, '');
	const domain = String(domainName ?? '').toLowerCase();
	if (!text || !domain) return text;
	return text === domain || text.endsWith(`.${domain}`) ? text : `${text}.${domain}`;
}

// the attached domain a host lies below, by name ('' : none)
export function hostDomainGet(host, domainNameList) {
	return (domainNameList ?? []).filter((name) => host.endsWith(`.${name}`)).sort((a, b) => b.length - a.length)[0] ?? '';
}

// why a host is no address, in words ('' : it may be one); what the service refuses, said before it is asked
export function hostProblemGet(host, domainNameList) {
	if (!host) return 'Type the name the address gets.';
	if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host) || host.length > 253) return 'A name is made of letters, digits and "-", its parts joined by ".".';
	if (!hostDomainGet(host, domainNameList)) return (domainNameList ?? []).length ? `It lies below no attached domain (${domainNameList.join(', ')}).` : 'No domain is attached.';
	return '';
}

export function domainNameProblemGet(name) {
	const text = String(name ?? '').trim().toLowerCase();
	return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(text) ? '' : 'A domain is a name like example.dev: letters, digits and "-", its parts joined by ".".';
}

// the words of a group of endpoints of the backend itself
const ENDPOINT_GROUP_LABEL_BY_ID = { api: 'The apis of the services', site: 'The sites of the portals', portal: 'The sites of the portals' };

// the endpoints of the backend by their group, in the order the service lists them
export function endpointGroupListBuild(endpointList) {
	const groupList = [];
	for (const endpoint of endpointList ?? []) {
		const id = endpoint.group || endpoint.kind || '';
		let group = groupList.find((one) => one.id === id);
		if (!group) groupList.push(group = { id, label: ENDPOINT_GROUP_LABEL_BY_ID[id] ?? id, endpointList: [] });
		group.endpointList.push(endpoint);
	}
	return groupList;
}

// ----------------------------------------------------------------------------- versions
//
// which versions of its doc pages a deployment builds: its pin (doc/remote-deploy-contract.md#which-versions-it-builds).
// "live": what they hold now; "version": one version of each, named by doc page. A mount list (of
// a check, of a build, of the workspace as the vault lists it) names the doc pages: { docPageId, alias, name }

// the name of a doc page of a mount list, by its id: its name, else its alias, else a word for it
function mountNameGet(mountList, docPageId, isShort) {
	const mount = (mountList ?? []).find((one) => one.docPageId === docPageId);
	if (!mount) return 'a doc page';
	return (isShort ? mount.alias || mount.name : mount.name || mount.alias) || 'a doc page';
}

// versions by doc page, in the order of the mounts: "Version 1 of Guide, 1 of Notes"; short, where a
// node is tight: "guide v1 · notes v1". A version 0 is a doc page read as it held then ("as it was")
export function versionListText(versionByDocPageId, mountList, { isShort = false } = {}) {
	const idList = Object.keys(versionByDocPageId ?? {});
	const orderOf = (id) => {
		const index = (mountList ?? []).findIndex((one) => one.docPageId === id);
		return index < 0 ? idList.length + idList.indexOf(id) : index;
	};
	const partList = [...idList].sort((a, b) => orderOf(a) - orderOf(b)).map((id, index) => {
		const version = Number(versionByDocPageId[id]) || 0;
		const name = mountNameGet(mountList, id, isShort);
		if (isShort) return version ? `${name} v${version}` : `${name} as it was`;
		if (!version) return `${name} as it was`;
		return index === 0 ? `Version ${version} of ${name}` : `${version} of ${name}`;
	});
	return partList.join(isShort ? ' · ' : ', ');
}

// what a deployment builds of its doc pages, as its facts say it
export function pinText(pin, mountList, option) {
	if (pin?.mode !== 'version') return option?.isShort ? 'what they hold now' : 'What the doc pages hold now';
	return versionListText(pin.versionByDocPageId, mountList, option) || 'no version named';
}

// what a build was built of: the versions of its mounts, or what they held then
export function buildVersionText(source, option) {
	const mountList = source?.mountList ?? [];
	if (source?.pinMode !== 'version' || !mountList.some((mount) => mount.version)) return option?.isShort ? 'as they were' : 'What the doc pages held then';
	return versionListText(Object.fromEntries(mountList.map((mount) => [mount.docPageId, mount.version ?? 0])), mountList, option);
}

// the versions a deployment starts its dialog at: those it names, else the one each holds, else its latest
export function pinVersionStartGet(pin, mountList) {
	return Object.fromEntries((mountList ?? []).map((mount) => [mount.docPageId, Number(pin?.versionByDocPageId?.[mount.docPageId]) || mount.versionAt || mount.versionLast || 0]));
}

// the ways a deployment builds its doc pages, as its dialog offers them
export const PIN_CHOICE_LIST = [
	{ id: 'live', label: 'What they hold now', says: 'Each doc page as it is when a build is asked' },
	{ id: 'latest', label: 'The latest version of each', says: 'Each at its latest version now: set again to take a later one' },
	{ id: 'version', label: 'Versions chosen', says: 'One version of each, chosen below: a build of them is the same' },
];

// why a choice of the dialog is not set, in words ('' : it is). choice: live | latest | version;
// versionByDocPageId: what is chosen for "version"
export function pinSetReasonGet(pin, choice, versionByDocPageId, mountList) {
	const list = mountList ?? [];
	if (choice !== 'live' && list.length === 0) return 'The workspace mounts no doc page';
	const noneList = list.filter((mount) => !mount.versionLast);
	if (choice !== 'live' && noneList.length) return `${noneList.map((mount) => mount.name || mount.alias).join(', ')} ${noneList.length === 1 ? 'has' : 'have'} no version yet: freeze one in the vault first`;
	const latest = Object.fromEntries(list.map((mount) => [mount.docPageId, mount.versionLast]));
	const next = choice === 'live' ? null : choice === 'latest' ? latest : versionByDocPageId;
	if (choice === 'version' && list.some((mount) => !(Number(next?.[mount.docPageId]) >= 1 && Number(next[mount.docPageId]) <= mount.versionLast))) return 'Choose a version of every doc page';
	const isSame = choice === 'live' ? pin?.mode !== 'version'
		: pin?.mode === 'version' && list.every((mount) => Number(pin.versionByDocPageId?.[mount.docPageId]) === Number(next[mount.docPageId]));
	return isSame ? 'It is what it builds now' : '';
}

// the problems a check of a deployment says of its versions, each with the one thing to do
export const DEPLOYMENT_PROBLEM_BY_KIND = {
	versionNone: { todo: 'Set its versions again (Builds, among its facts): a doc page mounted since has none named.' },
	versionGone: { todo: 'Choose another version of it, or build what it holds now (Builds, among its facts).' },
};

// the versions a product is at, part by part: what its targets show (placeList), else what its parts
// name. [{ path, deploymentId, deploymentName, versionByDocPageId, isPlaced }]
export function productVersionListBuild(product) {
	const place = (product?.placeList ?? [])[0];
	return (product?.partList ?? []).map((part) => {
		const placed = place?.partList?.find((one) => one.path === part.path);
		return {
			path: part.path, deploymentId: part.deploymentId, deploymentName: part.deploymentName,
			versionByDocPageId: placed?.versionByDocPageId ?? (part.pin?.mode === 'version' ? part.pin.versionByDocPageId : {}),
			isPlaced: Boolean(placed), isLive: part.pin?.mode !== 'version',
		};
	});
}

// the doc pages of the parts of a product a newer version is of than the one it is at. A part that
// builds what its doc pages hold now has none: an upgrade does not set it.
// mountListOf(deploymentId): the mounts of a part as its check read them (versionLast), or []
export function productNewerListBuild(product, mountListOf) {
	const newerList = [];
	for (const part of productVersionListBuild(product)) {
		if (part.isLive) continue;
		for (const mount of mountListOf(part.deploymentId) ?? []) {
			const at = Number(part.versionByDocPageId?.[mount.docPageId]) || 0;
			if (mount.versionLast > at) newerList.push({ path: part.path, deploymentId: part.deploymentId, docPageId: mount.docPageId, alias: mount.alias, name: mount.name, at, last: mount.versionLast });
		}
	}
	return newerList;
}

// "Newer: guide v2, notes v3"
export function productNewerText(newerList) {
	return newerList.length ? `Newer: ${newerList.map((one) => `${one.alias || one.name} v${one.last}`).join(', ')}` : '';
}

// the state of the upgrade of a product, in the tone its badge is drawn in
export const UPGRADE_STATE_BY_ID = {
	building: { tone: 'busy', label: 'upgrading', says: 'Every part is being built at the latest versions; then it is placed where it was shown.' },
	placed: { tone: 'ok', label: 'upgraded', says: 'Built at the latest versions, and placed at every target that showed it.' },
	failed: { tone: 'error', label: 'upgrade failed', says: 'Nothing was placed: its targets show what they showed.' },
};

// why a product is not upgraded now, in words ('' : it is). isRead: the checks of its parts were
// read (they say the latest versions). Who may change a product is said by the store
export function productUpgradeReasonGet(product, newerList, isRead) {
	if (product?.upgrade?.status === 'building') return 'An upgrade of it is at work: its builds are being built';
	const partList = product?.partList ?? [];
	if (partList.length === 0) return 'It has no part yet';
	if (partList.every((part) => part.pin?.mode !== 'version')) return 'No part names versions: a part that builds what its doc pages hold now is built again by Build, at its deployment';
	if (!isRead) return 'Reading the latest versions of its doc pages';
	if (newerList.length === 0) return 'Every part is at the latest versions of its doc pages: nothing newer to upgrade to';
	return '';
}

// -------------------------------------------------------------------------------- lanes
//
// the top place draws one lane per deployment: its workspace and its environment, what they were
// last built into, and the targets that build (or an older one) is placed at

export function laneListBuild({ deploymentList = [], environmentList = [], targetList = [], workspaceList = [] }) {
	return deploymentList.map((deployment) => {
		const workspace = workspaceList.find((one) => one.vaultId === deployment.source?.vaultId && one.workspaceId === deployment.source?.workspaceId);
		return {
			deployment,
			// the workspace as the vault has it now; undefined while the vault was not asked, or when it is gone
			workspace,
			environment: environmentList.find((one) => one.environmentId === deployment.environmentId),
			build: deployment.buildLatest ?? null,
			placeList: (deployment.placeList ?? []).map((place) => {
				const target = targetList.find((one) => one.targetId === place.targetId);
				const address = (target?.addressList ?? []).find((one) => one.status === 'live');
				return {
					...place, target,
					// what people open: a name given to the target when it has one, else its generated address
					urlShown: address?.url ?? place.url,
					// the target shows a build older than the latest one that was built
					isOlder: Boolean(deployment.buildReady) && place.buildId !== deployment.buildReady.buildId,
				};
			}),
		};
	});
}

// ------------------------------------------------------------------------------ products
//
// a product is deployments of the account placed as one application for other people
// (../../../product/doc/README.md): the role an account holds to be let in (its permission), its
// parts (each a deployment at a path of its address), its ways in (the pages a person signs in
// or registers at), and the portal its address opens (its entry)

// what the form of a way in opens with
export const GATE_INTENT_LIST = [
	{ id: 'signIn', label: 'Sign in', says: 'The form opens to sign in.' },
	{ id: 'signUp', label: 'Register', says: 'The form opens to register: a person makes an account there.' },
];

export function gateIntentLabelGet(id) {
	return GATE_INTENT_LIST.find((one) => one.id === id)?.label ?? String(id ?? '');
}

// who registers under a sign-up policy, by its mode
const POLICY_MODE_LABEL_BY_ID = { closed: 'nobody registers', allowList: 'the addresses it lists register', open: 'anybody registers' };

export function policyModeLabelGet(mode) {
	return POLICY_MODE_LABEL_BY_ID[mode] ?? String(mode ?? '');
}

// a sign-up policy in one line: who registers, in which ways, and the roles its accounts are given
export function policyText(policy) {
	if (!policy) return '';
	const wayList = policy.wayList ?? [];
	const roleList = policy.roleList ?? [];
	return [policyModeLabelGet(policy.mode), wayList.length ? `by ${wayList.join(', ')}` : '', roleList.length ? `gives ${roleList.join(', ')}` : 'gives no role'].filter(Boolean).join(' · ');
}

// the roles a permission is picked among: each with the sign-up policies that give it
export function roleChoiceListBuild(check) {
	return (check?.roleList ?? []).map((role) => ({
		role, policyNameList: (check?.policyList ?? []).filter((policy) => (policy.roleList ?? []).includes(role)).map((policy) => policy.name),
	}));
}

// the path of a part as it stands in the address of the product: "/" for the entry part
export function partPathText(path) {
	return `/${path ?? ''}`;
}

// one word of an address: the word of a way in, the path of a part below the entry
const WORD_REGEX = /^[a-z][a-z0-9-]{0,30}$/;
const WORD_SAYS = 'one word of an address: lower case letters, digits and "-", starting with a letter';

// the next free word made of a name: "Guide site" -> "guide-site", then "guide-site-2"
export function wordNextGet(text, usedList) {
	let base = String(text ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
	if (!/^[a-z]/.test(base)) base = base ? `part-${base}` : 'part';
	base = base.slice(0, 24).replace(/-+$/, '');
	const used = new Set(usedList ?? []);
	if (!used.has(base)) return base;
	for (let index = 2; ; index += 1) if (!used.has(`${base}-${index}`)) return `${base}-${index}`;
}

// why a word is no way in of a product, in words ('' : it may be one). keySelf: the word the way
// in being changed has now
export function gateKeyProblemGet(key, product, keySelf) {
	const word = String(key ?? '');
	if (!word) return 'Type the word of the way in: it stands in its address.';
	if (!WORD_REGEX.test(word)) return `The word of a way in is ${WORD_SAYS}.`;
	if (word !== keySelf && (product?.gateList ?? []).some((one) => one.key === word)) return `Another way in has the word ${word}.`;
	if ((product?.partList ?? []).some((one) => one.path === word)) return `A part of the product is at /${word}: a way in takes another word.`;
	return '';
}

// why a path is no path of a part, in words ('' : it may be one; the path '' is the entry part).
// pathSelf: the path the part being changed has now
export function partPathProblemGet(path, product, pathSelf) {
	const word = String(path ?? '');
	const partList = product?.partList ?? [];
	if (word !== pathSelf && partList.some((one) => one.path === word)) return word ? `Another part is at /${word}.` : `${partList.find((one) => one.path === '')?.deploymentName || 'Another part'} is at /: one part is the entry.`;
	if (!word) return '';
	if (!WORD_REGEX.test(word)) return `The path of a part is ${WORD_SAYS}.`;
	if ((product?.gateList ?? []).some((one) => one.key === word)) return `/${word} is a way in of the product: a part takes another path.`;
	return '';
}

// the whole list of ways in after one is set (keyBefore: the word it had; '' : a new one) or taken
// out (gate: null), as the service takes it: one of them the default, the first when none says so
export function gateListSet(gateList, keyBefore, gate) {
	const list = (gateList ?? []).map((one) => ({ ...one }));
	const index = keyBefore ? list.findIndex((one) => one.key === keyBefore) : -1;
	if (gate === null) {
		if (index >= 0) list.splice(index, 1);
	} else if (index >= 0) list[index] = { ...list[index], ...gate };
	else list.push({ title: '', says: '', intent: 'signIn', policy: '', isDefault: false, ...gate });
	const chosen = gate?.isDefault ? gate.key : list.find((one) => one.isDefault)?.key ?? list[0]?.key;
	return list.map((one) => ({ key: one.key, title: one.title ?? '', says: one.says ?? '', intent: one.intent, policy: one.policy ?? '', isDefault: one.key === chosen }));
}

// the whole list of parts after one is set (pathBefore: the path it had; undefined: a new one) or
// taken out (part: null), as the service takes it
export function partListSet(partList, pathBefore, part) {
	const list = (partList ?? []).map((one) => ({ path: one.path, deploymentId: one.deploymentId }));
	const index = pathBefore === undefined ? -1 : list.findIndex((one) => one.path === pathBefore);
	if (part === null) {
		if (index >= 0) list.splice(index, 1);
	} else if (index >= 0) list[index] = { path: part.path, deploymentId: part.deploymentId };
	else list.push({ path: part.path, deploymentId: part.deploymentId });
	return list;
}

// why a release of a product would have nothing to open, in words ('' : it is placed), from the
// product as the overview says it. the check of the product says the same, and more
export function productStopReasonGet(product) {
	const partList = product?.partList ?? [];
	if (partList.length === 0) return 'It has no part yet: add a deployment at /';
	if (!partList.some((one) => one.isEntry)) return 'No part is at /: nothing would open at its address';
	const unbuilt = partList.find((one) => !one.buildReady);
	if (unbuilt) return `The part at ${partPathText(unbuilt.path)} (${unbuilt.deploymentName || 'its deployment'}) has no build that was built: build it first`;
	return '';
}

// the problems the check of a product says, by their kind. isStop: a release would have nothing
// to open; todo: the one thing to do about it
export const PRODUCT_PROBLEM_BY_KIND = {
	noPart: { isStop: true, todo: 'Add a part: a deployment at /.' },
	noEntry: { isStop: true, todo: 'Put one part at /.' },
	partGone: { isStop: true, todo: 'Take the part out, or name another deployment.' },
	partNotBuilt: { isStop: true, todo: 'Build its deployment.' },
	noRole: { isStop: false, todo: 'Pick the role an account holds to be let in.' },
	policyUnknown: { isStop: false, todo: 'Pick a sign-up policy the backend has, or none.' },
	policyRoleNotGiven: { isStop: false, todo: 'Pick a policy that gives the role, or have whoever runs the backend add the role to this one.' },
	entryUnknown: { isStop: false, todo: 'Pick the entry again, among the portals of the entry part.' },
	entryNotChecked: { isStop: false, todo: 'Check again once the vault service and the code service are reached.' },
};

// what the address of a product opens, in words: a portal of its entry part by its label, the
// portal its id names said in words where the portals of the part were not read (or list no such
// one), or what the build of the entry part opens
export function entryLabelGet(portalList, portalId) {
	if (!portalId) return 'what its build opens';
	const label = (portalList ?? []).find((one) => one.portalId === portalId)?.label;
	if (label) return label;
	// the ids a page gives its portals: docPage:{alias}/doc, frontend:{objectId}/{name}
	const doc = /^docPage:([^/]+)\/doc$/.exec(portalId);
	if (doc) return `the documents of ${doc[1]}`;
	const object = /^frontend:[^/]+\/(.+)$/.exec(portalId);
	if (object) return `the portal ${object[1]} of an object`;
	return portalId;
}

// the address of a way in at a target: the word of the way in below the address of the target
export function gateAddressGet(targetUrl, key) {
	const base = String(targetUrl ?? '');
	return `${base}${base.endsWith('/') ? '' : '/'}${key}`;
}

// one lane per product, for the top place and for the place of a product: who is let in (its
// role, its ways in), what it shows (its parts), and the targets made for it
export function productLaneListBuild({ productList = [], targetList = [], releaseList = [] }) {
	return productList.map((product) => ({
		product,
		stopReason: productStopReasonGet(product),
		targetList: targetList.filter((target) => target.product?.productId === product.productId).map((target) => {
			const address = (target.addressList ?? []).find((one) => one.status === 'live');
			// the parts the target shows, as its release placed them; the entry part alone when the release is not listed
			const placedList = releaseList.find((release) => release.releaseId === target.release?.releaseId)?.partList
				?? (target.release ? [{ path: '', deploymentId: target.release.deploymentId, buildId: target.release.buildId }] : []);
			return {
				target,
				// what people open: a name given to the target when it has one, else its generated address
				urlShown: address?.url ?? target.url,
				isShown: Boolean(target.release),
				// a part was built again, taken out or added since the target was placed
				isOlder: Boolean(target.release) && (product.partList ?? []).some((part) => {
					const placed = placedList.find((one) => one.path === part.path);
					return part.buildReady && (!placed || placed.buildId !== part.buildReady.buildId);
				}),
			};
		}),
	}));
}

// ----------------------------------------------------------------------------- the way in
//
// the page a visitor lands on at {target}/__gate/?key={key}&to={path}, and at a target that shows
// a product at {target}/__gate/?key={key}&gate={word} (doc/remote-deploy-contract.md#what-a-target-answers)

// what the address of the way in asks for: the key of the target, where the visitor wanted to go,
// and, at a target that shows a product, which of its ways in (its word)
export function gateQueryRead(search) {
	const query = new URLSearchParams(String(search ?? ''));
	return { key: query.get('key') ?? '', to: query.get('to') ?? '', gate: query.get('gate') ?? '' };
}

// the target a way in is of, from its own address: { key, host, gate, to, base }. the edge sends a
// visitor here with the key in the query; a way in opened by its plain address (a person coming
// back from the link of an email, a link to {target}/__gate/) has none, and is the way in of the
// target its address lies below: the word before "__gate" at a generated address ("/abc123/__gate/"),
// else the host of a name given to the target (key '': asked for by host)
export function gatePlaceRead({ search, pathname, hostname }) {
	const query = gateQueryRead(search);
	const base = gateBaseGet(pathname);
	const isAtGate = /(^|\/)__gate(\/|$)/.test(String(pathname ?? ''));
	const word = isAtGate ? base.split('/').filter(Boolean).pop() ?? '' : '';
	const key = query.key || (/^[0-9a-z]{4,32}$/.test(word) ? word : '');
	return { ...query, key, host: key || !isAtGate ? '' : String(hostname ?? '').toLowerCase(), base };
}

// what a way in of a product opens its form with, in words
export const GATE_INTENT_LABEL_BY_ID = { signIn: 'Sign in', signUp: 'Register' };

// the address of another way in of the same target, from the page of one: the same page, asked
// for by its word (the target is known by the address the page lies at, or by its key)
export function gateHrefGet({ base, key, gate }) {
	const query = new URLSearchParams({ ...(key ? { key } : {}), gate });
	return `${base}__gate/?${query.toString()}`;
}

// the address of the target, as a path: the page's own path up to and without "__gate/…" ("/abc123/"
// at a generated address, "/" at a named one). a page that does not lie at a way in (a document
// showing the mode) answers the folder it lies in
export function gateBaseGet(pathname) {
	const path = String(pathname ?? '') || '/';
	const index = path.search(/(^|\/)__gate(\/|$)/);
	if (index >= 0) return path.slice(0, path[index] === '/' ? index + 1 : index) || '/';
	return path.slice(0, path.lastIndexOf('/') + 1) || '/';
}

// where the visitor goes once let in: {base}{to}, as far as it stays at this origin and below the
// target. anything else (an absolute url, "//host", a way out by "..") goes to the top of the target
export function gateDestinationGet({ base, to, origin }) {
	const text = String(to ?? '');
	if (!text || /^[/\\]/.test(text) || /[\\\u0000-\u001f\u007f]/.test(text) || /^[a-z][a-z0-9+.-]*:/i.test(text)) return base;
	let url;
	try {
		url = new URL(`${base}${text}`, origin);
	} catch {
		return base;
	}
	if (url.origin !== origin || !url.pathname.startsWith(base)) return base;
	return `${url.pathname}${url.search}${url.hash}`;
}

// A visitor the edge sent to the way in from a place of the target whose address carried a return
// of the auth layer (?auth=…: a link of an account opened at a page of a product). The return is
// the way in's to take, before anybody signs in: a visitor who came by a link enters by it. The
// address of the way in with what the place carried as its own query, the place kept without it;
// '' when the place carried no return
export function gateReturnHrefGet({ base, key, gate, to }) {
	const text = String(to ?? '');
	const queryAt = text.indexOf('?');
	if (queryAt < 0) return '';
	const hashAt = text.indexOf('#', queryAt);
	const carried = new URLSearchParams(text.slice(queryAt + 1, hashAt < 0 ? undefined : hashAt));
	if (!carried.get('auth')) return '';
	const query = new URLSearchParams({ ...(key ? { key } : {}), ...(gate ? { gate } : {}) });
	// what the way in reads of its own address is the way in's, never taken from the place
	for (const [name, value] of carried) if (!['key', 'gate', 'to'].includes(name)) query.append(name, value);
	const path = text.slice(0, queryAt);
	if (path) query.set('to', path);
	return `${base}__gate/?${query.toString()}`;
}

// the cookie of the target a visitor who was let in carries
export function gateCookieBuild({ cookieName, token, maxAgeSec }, base, isSecure) {
	return `${cookieName}=${token}; Path=${base}; Max-Age=${maxAgeSec}; SameSite=Lax${isSecure ? '; Secure' : ''}`;
}

// what the name of the cookie of a target begins with, where a service says nothing else
// (gate.cookiePrefix of its status): the cookie of the target {key} is {prefix}{key}
export const GATE_COOKIE_PREFIX_DEFAULT = 'rdg_';

// the target a page is served as, where people enter it by a way in: { key, base } | null, for a
// page that builds an address of that way in (a link of an account opens a product at its way in).
// The edge serves a target below its key ("/abc123/…") or at the top of a name given to it, and an
// address alone does not tell a key from a folder of any site; what does is the cookie of the gate,
// which whoever was let in carries for exactly that target. A page served to anybody (a public
// target, a development server, a site elsewhere) carries none: null.
//   pathname       where the page lies (location.pathname)
//   cookie         the cookies the page reads (document.cookie)
//   cookiePrefix   what the service names the cookie of a target with (the default when absent)
//   -> key: the key of the target; base: its address as a path ("/abc123/", or "/" at a name of its own)
export function deployTargetOfLocationGet({ pathname, cookie, cookiePrefix = GATE_COOKIE_PREFIX_DEFAULT } = {}) {
	const prefix = String(cookiePrefix || GATE_COOKIE_PREFIX_DEFAULT);
	const keyList = String(cookie ?? '').split(';').map((one) => one.split('=')[0].trim())
		.filter((name) => name.startsWith(prefix)).map((name) => name.slice(prefix.length)).filter((key) => /^[0-9a-z]{4,32}$/.test(key));
	if (keyList.length === 0) return null;
	// below its key: the first word of the path that is a key the page holds the cookie of
	const wordList = String(pathname ?? '').split('/').filter(Boolean);
	const index = wordList.findIndex((word) => keyList.includes(word));
	if (index >= 0) return { key: wordList[index], base: `/${wordList.slice(0, index + 1).join('/')}/` };
	// at a name of its own the path holds no key: the cookie of the one target that name shows
	return keyList.length === 1 ? { key: keyList[0], base: '/' } : null;
}
