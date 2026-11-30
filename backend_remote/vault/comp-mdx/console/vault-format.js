// How the console says the things of a vault service: the kinds of roots, the words of its
// actions, the place the reader is at, a path of a file, an alias. Pure, so it is tested without a
// page (vault-format.test.js). What every console says the same way (a size, a count, a duration)
// is the kit's (remote-console: remote-format.js), handed on here.
import { countText } from '../../../console/comp-mdx/kit/remote-format.js';

export { countText, durationText, sizeText } from '../../../console/comp-mdx/kit/remote-format.js';

// a root is the folder of a doc page or of a workspace (doc/README.md#a-root-is-a-folder)
export const ROOT_KIND_LIST = [
	{ id: 'docPage', section: 'doc-page', idKey: 'docPageId', one: 'doc page', many: 'doc pages', label: 'Doc pages', nameDefault: 'Doc page' },
	{ id: 'workspace', section: 'workspace', idKey: 'workspaceId', one: 'workspace', many: 'workspaces', label: 'Workspaces', nameDefault: 'Workspace' },
];
export const ROOT_KIND_BY_ID = Object.fromEntries(ROOT_KIND_LIST.map((kind) => [kind.id, kind]));
export const ROOT_KIND_BY_SECTION = Object.fromEntries(ROOT_KIND_LIST.map((kind) => [kind.section, kind]));

// the sections of a vault, in the order a vault shows them
export const SECTION_LIST = [
	{ id: 'doc-page', label: 'Doc pages', one: 'doc page', many: 'doc pages' },
	{ id: 'workspace', label: 'Workspaces', one: 'workspace', many: 'workspaces' },
	{ id: 'snapshot', label: 'Snapshots', one: 'snapshot', many: 'snapshots' },
];
export const SECTION_BY_ID = Object.fromEntries(SECTION_LIST.map((section) => [section.id, section]));

// where a doc page is filed (doc/README.md#the-concepts), in the order a vault shows them
//   label   where it is filed, as the switch over the doc pages of a vault says it
//   word    the state of one doc page, as its badge says it, in the tone `tone`
//   lock    why its files are not changed there ('' : they are)
export const DOC_PAGE_STATE_LIST = [
	{ id: 'active', label: 'In use', word: 'active', tone: 'ok', lock: '' },
	{ id: 'archived', label: 'Archive', word: 'archived', tone: 'plain', lock: 'The doc page is archived, so its files are not changed: unarchive it first' },
	{ id: 'trashed', label: 'Trash', word: 'in the trash', tone: 'error', lock: 'The doc page is in the trash, so its files are not changed: restore it first' },
];
export const DOC_PAGE_STATE_BY_ID = Object.fromEntries(DOC_PAGE_STATE_LIST.map((state) => [state.id, state]));

// the state of a root: a doc page says it; a workspace has none, and counts as active
export function rootStateGet(root) {
	return DOC_PAGE_STATE_BY_ID[root?.state] ? root.state : 'active';
}

// where Restore puts a doc page of the trash: where it was filed before (its history, newest last)
export function rootStateBeforeGet(root) {
	const history = root?.stateHistory ?? [];
	return history[history.length - 2]?.state === 'archived' ? 'archived' : 'active';
}

// which workspaces mount a doc page, as a reason: "2 workspaces mount it: Site, Docs" ('' : none does)
export function mountedByText(nameList) {
	return nameList.length ? `${countText(nameList.length, 'workspace mounts', 'workspaces mount')} it: ${nameList.join(', ')}` : '';
}

export const ACTION_LABEL_BY_KIND = {
	fileImport: 'Import a zip',
	snapshotCreate: 'Take a snapshot',
	snapshotRestore: 'Restore a snapshot',
	rootRemove: 'Remove',
	templateFreeze: 'Freeze a template',
	templateInstantiate: 'Make an instance',
	versionFreeze: 'Freeze a version',
	versionPush: 'Push a version',
};

// ----------------------------------------------------------------------------- versions
//
// a version is the files of a doc page frozen, numbered by the doc page: 1, 2, 3, never rewritten
// (@react-doc/backend_remote/version/doc/README.md). A doc page says its latest one and the one it
// holds: version: { last, at, isChanged }

// the version a doc page holds, as its facts say it: "version 2", "version 2, changed since",
// "version 1 (the latest is 2)", "no version yet"
export function docPageVersionText(version) {
	const last = Number(version?.last) || 0;
	const at = Number(version?.at) || 0;
	if (!last) return 'no version yet';
	if (at && at === last && !version.isChanged) return `version ${last}`;
	if (at && at !== last && !version.isChanged) return `version ${at} (the latest is ${last})`;
	return `version ${last}, changed since`;
}

// the same, short, where a node or a row is tight: "v2", "v2+" (changed since), '' (none yet)
export function versionShortText(version) {
	const last = Number(version?.last) || 0;
	if (!last) return '';
	const at = Number(version?.at) || 0;
	if (at && at !== last && !version.isChanged) return `v${at}`;
	return `v${last}${version.isChanged || !at ? '+' : ''}`;
}

// why no version is frozen of a doc page now, in words ('' : one is): it holds its latest version as
// it is, or it is in the trash. what is at work on it is said by the store
export function versionFreezeReasonGet(root) {
	if (!root) return 'The doc page is gone';
	if (root.state === 'trashed') return 'A doc page in the trash is not frozen: restore it first';
	const version = root.version ?? {};
	if (version.last && !version.isChanged) return `It holds version ${version.at || version.last} as it is: there is nothing new to freeze`;
	return '';
}

// where a version came from, in a few words: "cli · 7ddbff8 +changes", "console"
export function versionOriginText(version) {
	const origin = version?.origin ?? {};
	const git = origin.git;
	const commit = git?.commit ? `${String(git.commit).slice(0, 7)}${git.isDirty ? ' +changes' : ''}` : '';
	return [origin.kind || 'console', commit].filter(Boolean).join(' · ');
}

// the same, whole, for the title of its cell: the tool, the branch, the commit
export function versionOriginTitle(version) {
	const origin = version?.origin ?? {};
	const partList = [
		origin.kind === 'cli' ? 'pushed by the command line, with a key' : origin.kind === 'maintain' ? 'made at the maintenance door' : 'frozen in the console',
		origin.tool?.name ? `by ${origin.tool.name}${origin.tool.version ? ` ${origin.tool.version}` : ''}` : '',
		origin.git?.commit ? `of the commit ${origin.git.commit}${origin.git.branch ? ` on ${origin.git.branch}` : ''}${origin.git.isDirty ? ', with files not committed' : ''}` : '',
	];
	return partList.filter(Boolean).join(', ');
}

// why a version is not removed, in words ('' : it is)
export function versionRemoveReasonGet(version) {
	return version?.isLatest ? 'The latest version is not removed: a push and a freeze are counted from it' : '';
}

// ---------------------------------------------------------------------------------- keys
//
// a key of the vault service lets a program (the command line of react-doc, a job of a ci) push
// versions as the account (@react-doc/backend_remote/key/doc/README.md): the permission version.push,
// over one doc page or every doc page of a vault

export const PERMISSION_PUSH = 'version.push';

// what one grant of a key opens, in words of the vault: "push versions of Guide", "push versions of
// every doc page of Main vault". nameGet(kind, id) -> the name of a vault or a doc page, '' when
// the account has none of that id now
export function keyGrantTextGet(grant, nameGet) {
	if (grant?.permission !== PERMISSION_PUSH) return String(grant?.permission ?? '');
	const vaultName = nameGet('vault', grant.vaultId) || 'a vault gone since';
	if (!grant.docPageId) return `push versions of every doc page of ${vaultName}`;
	return `push versions of ${nameGet('docPage', grant.docPageId) || 'a doc page gone since'}`;
}

// what a new push key may open, made from a doc page: that doc page, or every doc page of its vault
export function pushKeyChoiceListBuild(vault, docPage) {
	return [
		{
			id: 'docPage', main: `${docPage.name} only`, sub: `push versions of ${docPage.name}, and read its versions: nothing else`,
			grantList: [{ permission: PERMISSION_PUSH, vaultId: docPage.vaultId, docPageId: docPage.rootId }],
		},
		{
			id: 'vault', main: `Every doc page of ${vault?.name ?? 'the vault'}`, sub: 'push versions of any doc page of the vault, one made later too',
			grantList: [{ permission: PERMISSION_PUSH, vaultId: docPage.vaultId }],
		},
	];
}

// the lines a desk runs to push a doc page with a key: where the folder is pushed, the key, a push.
// dir: the folder of the doc page ("." : run in it)
export function pushLineListBuild({ url, vaultId, docPageId, dir = '.' }) {
	return [
		`react-doc remote set ${dir} --url ${url} --vault ${vaultId} --doc-page ${docPageId}`,
		`react-doc remote key ${dir}`,
		`react-doc remote push ${dir} --note "what this version is"`,
	];
}

// ---------------------------------------------------------------------------- templates
//
// a template is a workspace (with its doc pages) or a doc page, frozen so that accounts make their
// own of it (@react-doc/backend_remote/template/doc/README.md)

// who may make an instance of a template
export const TEMPLATE_AUDIENCE_LIST = [
	{ id: 'owner', label: 'Only me', says: 'Nobody else finds it. What a new template is.' },
	{ id: 'account', label: 'Every account', says: 'Every account the service serves finds it among its templates and makes instances of it.' },
	{ id: 'member', label: 'Listed accounts', says: 'The accounts listed, and the accounts holding a listed role, find it and make instances of it.' },
];
export const TEMPLATE_AUDIENCE_BY_ID = Object.fromEntries(TEMPLATE_AUDIENCE_LIST.map((one) => [one.id, one]));

// what becomes of a partition (or a storage point) of a template in an instance
//   word    in one word, as its badge says it, in the tone `tone`
export const TEMPLATE_FATE_BY_ID = {
	copied: { word: 'copied', tone: 'ok', says: 'Its items are files of the template: every instance gets them as they were frozen.' },
	ownSpace: { word: 'starts empty', tone: 'plain', says: 'Kept at a storage point, at a space of the instance: the template holds nothing of it, and each instance fills its own.' },
};

// what a template is of: "a workspace with 2 doc pages", "a doc page"
export function templateHoldText(template) {
	const version = templateHeadGet(template);
	const pageCount = (version?.rootList ?? []).filter((root) => root.kind === 'docPage').length;
	if (template?.kind !== 'workspace') return 'a doc page';
	return version ? `a workspace with ${countText(pageCount, 'doc page', 'doc pages')}` : 'a workspace';
}

// the head version of a template, as it was answered (undefined: not frozen yet)
export function templateHeadGet(template) {
	return (template?.versionList ?? []).find((version) => version.version === template.version);
}

// why no instance of a template is made now, in words ('' : one is)
export function templateUseReasonGet(template) {
	if (!template) return 'The template is gone';
	if (!template.version) return template.actionIdActive ? 'Its first version is being frozen' : 'It has no version yet: freeze one first';
	const usage = template.usage ?? {};
	if (usage.isAllowed === false) return 'The template is not offered to this account';
	if (usage.instanceCount >= usage.instanceCountMax) {
		return usage.instanceCountMax === 0 ? 'This account may hold no instance of it' : `The account holds ${usage.instanceCount} of the ${countText(usage.instanceCountMax, 'instance', 'instances')} it may hold of it: remove one first`;
	}
	return '';
}

// how many instances the account holds of how many it may: "1 of 3"
export function templateUsageText(template) {
	const usage = template?.usage ?? {};
	return `${usage.instanceCount ?? 0} of ${usage.instanceCountMax ?? 0}`;
}

// who offers a template, as the account that looks at it reads it
export function templateOwnerText(template) {
	return template?.isOwn ? 'you' : template?.owner?.userName || 'another account';
}

// the parts a model counts, in the order they are said (doc/README.md#the-model-what-a-root-holds)
export const PART_LIST = [
	{ id: 'document', one: 'document', many: 'documents', label: 'Documents' },
	{ id: 'file', one: 'other file', many: 'other files', label: 'Other files' },
	{ id: 'meta', one: 'metadata file', many: 'metadata files', label: 'Metadata files' },
	{ id: 'assetItem', one: 'asset item', many: 'asset items', label: 'Asset items' },
	{ id: 'objectFrontend', one: 'frontend object', many: 'frontend objects', label: 'Frontend objects' },
	{ id: 'objectItem', one: 'item of an object', many: 'items of objects', label: 'Items of objects' },
	{ id: 'managedRoot', one: 'virtual root', many: 'virtual roots', label: 'Virtual roots' },
	{ id: 'managedDoc', one: 'managed document', many: 'managed documents', label: 'Managed documents' },
	{ id: 'component', one: 'component', many: 'components', label: 'Components' },
	{ id: 'serviceTemplate', one: 'service template', many: 'service templates', label: 'Service templates' },
	{ id: 'serviceInstance', one: 'service instance', many: 'service instances', label: 'Service instances' },
	{ id: 'docPageInner', one: 'doc page inside', many: 'doc pages inside', label: 'Doc pages inside' },
];

export const IMPORT_MODE_LIST = [
	{ id: 'replace', label: 'Replace', says: 'It then holds what the zip holds, and nothing else: every file it has now that the zip has not is removed.' },
	{ id: 'merge', label: 'Merge', says: 'The files of the zip are written over what it has: a file of both is the zip\'s, and what the zip has not stays.' },
];

export function hashShort(hash) {
	return String(hash ?? '').slice(0, 10);
}

// ------------------------------------------------------------------------------ places
//
// the places of the console (VaultConsole.jsx):
//   /                                              the vaults, and how what they hold holds together
//   /vault/{vaultId}                               one vault: its doc pages (the section it opens on)
//   /vault/{vaultId}/{section}                     its doc pages, workspaces or snapshots
//   /vault/{vaultId}/{section}/{id}/{folder…}      one of them: its files, a folder at a time
//   /action                                        the actions
//   /template                                      the templates: the account's own, those offered to it
//   /template/{templateId}                         one template
//   /key                                           the keys of the account (a push key per doc page or vault)

export function vaultPlaceRead(path) {
	const partList = String(path ?? '').split('/').filter(Boolean);
	if (partList[0] === 'action') return { top: 'action', vaultId: '', section: '', id: '', rest: [] };
	// /template, /template/{templateId}
	if (partList[0] === 'template') return { top: 'template', vaultId: '', section: '', id: partList[1] ?? '', rest: [] };
	if (partList[0] !== 'vault') return { top: partList[0] ?? '', vaultId: '', section: '', id: '', rest: [] };
	return { top: 'vault', vaultId: partList[1] ?? '', section: partList[2] ?? '', id: partList[3] ?? '', rest: partList.slice(4) };
}

export function vaultPlaceBuild(vaultId = '', section = '', id = '', rest = []) {
	if (!vaultId) return '/';
	return `/${['vault', vaultId, section, id, ...rest].filter(Boolean).join('/')}`;
}

export function templatePlaceBuild(templateId = '') {
	return templateId ? `/template/${templateId}` : '/template';
}

// the place of a root, by its kind
export function rootPlaceBuild(vaultId, kind, rootId, rest = []) {
	return vaultPlaceBuild(vaultId, ROOT_KIND_BY_ID[kind]?.section ?? 'doc-page', rootId, rest);
}

// ------------------------------------------------------------------------------- paths

// a path of a root from the folder shown and what a person typed there: "a.md" in "guide" is
// "guide/a.md"; what is typed may name folders ("new/a.md"), and a leading "/" starts at the root
export function pathJoin(dir, typed) {
	const text = String(typed ?? '').trim();
	const partList = (text.startsWith('/') ? text : `${dir ?? ''}/${text}`).split('/').map((part) => part.trim()).filter(Boolean);
	return partList.join('/');
}

export function pathName(path) {
	return String(path ?? '').split('/').filter(Boolean).pop() ?? '';
}

export function pathDir(path) {
	return String(path ?? '').split('/').filter(Boolean).slice(0, -1).join('/');
}

// why a path is none, in words ('' : it is one); what the service refuses, said before it is asked
export function pathProblemGet(path) {
	if (!path) return 'A path is not empty.';
	if (path.split('/').some((part) => part === '.' || part === '..')) return 'A path stays inside its root: no "." or ".." in it.';
	if (/[\\\u0000-\u001f\u007f]/.test(path)) return 'A path has no "\\" and no control character.';
	if (new TextEncoder().encode(path).length > 1000) return 'A path is at most 1000 bytes.';
	return '';
}

// ------------------------------------------------------------------------------ aliases

// the word a doc page is named by in a workspace, made of its name: its ASCII letters and digits,
// lower case, the rest "-" (as the service makes the alias of a doc page of its name)
export function aliasBuild(name, fallback = 'page') {
	return String(name ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || fallback;
}

// the first alias of that base no mount of the list has: guide, guide-2, guide-3
export function aliasNext(base, aliasUsedList) {
	const usedSet = new Set(aliasUsedList);
	for (let index = 1; ; index += 1) {
		const alias = index === 1 ? base : `${base}-${index}`;
		if (!usedSet.has(alias)) return alias;
	}
}

// why an alias is none, in words ('' : it is one)
export function aliasProblemGet(alias, aliasOtherList = []) {
	if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(alias) || alias.length > 64) return 'An alias is one word: letters, digits, "_", "-", ".".';
	if (aliasOtherList.includes(alias)) return 'Another mount of this workspace has that alias.';
	return '';
}

// ------------------------------------------------------------------------------- files

const IMAGE_TYPE_REGEX = /^image\/(png|jpeg|gif|webp|svg\+xml|avif)$/;

// whether the bytes of a file are shown as a picture
export function isImageType(contentType) {
	return IMAGE_TYPE_REGEX.test(String(contentType ?? '').split(';')[0].trim());
}

// a content type as a person reads it: "text/markdown; charset=utf-8" -> "text/markdown"
export function contentTypeText(contentType) {
	return String(contentType ?? '').split(';')[0].trim();
}
