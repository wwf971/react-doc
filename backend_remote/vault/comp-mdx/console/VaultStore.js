import { observable, runInAction } from 'mobx';
import { PathNavStore } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/PathNav.js';
import { READ_LOADING, RemoteConsoleStore, storeObservableMake } from '../../../console/comp-mdx/kit/RemoteConsoleStore.js';
import { keyNameNext } from '../../../console/comp-mdx/kit/remote-format.js';
import { vaultApiCreate } from './VaultApi.js';
import {
	ACTION_LABEL_BY_KIND, DOC_PAGE_STATE_BY_ID, ROOT_KIND_BY_ID, ROOT_KIND_LIST, keyGrantTextGet, pathName, pushKeyChoiceListBuild, pushLineListBuild,
	rootPlaceBuild, rootStateGet, templatePlaceBuild, vaultPlaceBuild,
} from './vault-format.js';

// The state of the console of one vault service (doc/README.md#the-portal-and-the-console). What
// every console of the remote backend keeps (what the service is, whether the session is served,
// the overview and its polling while an action is open, the writes, what is open over it) is the
// store of the kit below this one (remote-console: RemoteConsoleStore). Here: what a vault service
// holds, what was read of one place (the files of a folder of a root, its model, the files of a
// folder of a snapshot), and its writes.
//
//   overview        { account, vaultList, docPageList, workspaceList, snapshotList, actionList }:
//                   everything of the account but its files
//   rootList        its doc pages and workspaces as roots: { kind, rootId, …the row }
//   a doc page      says where it is filed (state: active, archived, trashed) and which workspaces
//                   mount it (workspaceListMounting): any number of them
//   fileListGet     the files of a folder of a root, read once per revision of the root: a change
//                   raises the revision, the overview says so, and the folder shown is read again
//   templateList    the templates of the account, then those offered to it; the instances of
//                   one are the roots of the account that say it (root.from)
//   templateCheckGet  what a template of a root would hold, read once per revision of the root
//   versionListGet  the versions of a doc page, read again once the doc page says another latest
//                   version, another one held, or another revision
//   keys            the keys of the account (the kit's keyListGet): a push key is made from a doc page
//   a write         one request, then the overview read again

const CONSUMER = { kind: 'component', id: 'remote-vault.console', label: 'Vault service console' };
// how many files one change list touches when the status of the service does not say
const CHANGE_FILE_COUNT_DEFAULT = 40;
// what the note line says once the state of a doc page was set
const STATE_DONE_BY_ID = { active: 'is among the doc pages in use again', archived: 'is in the archive', trashed: 'is in the trash' };

// the methods a component calls while it draws: they only read (a place read once is asked for
// after the draw, never during it)
const READ_METHOD_LIST = [
	'vaultGet', 'rootGet', 'rootListOf', 'docPageListFiled', 'snapshotGet', 'snapshotListOf', 'snapshotListOfRoot', 'workspaceListMounting',
	'rootBusyReasonGet', 'rootFileLockReasonGet', 'fileListGet', 'modelGet', 'snapshotFileListGet', 'rootRead', 'limitGet',
	'templateGet', 'templateOfRootGet', 'instanceListOf', 'templateCheckGet', 'templateBusyReasonGet',
	'versionListGet', 'versionFileListGet', 'versionPlaceOf', 'versionNavProviderBuild', 'nameGet', 'keyGrantText', 'keyListOfDocPage', 'pushKeyUseGet',
];

export class VaultStore extends RemoteConsoleStore {
	// what was read of a root, by `${vaultId}|${rootId}|${path}`: { state, revision, itemList }
	fileListByKey = new Map();
	// by `${vaultId}|${rootId}`: { state, revision, model }
	modelByKey = new Map();
	// by `${vaultId}|${snapshotId}|${path}`: { state, itemList }; a snapshot never changes
	snapshotFileByKey = new Map();
	// what a template of a root would hold, by `${vaultId}|${rootId}`: { state, revision, check }
	templateCheckByKey = new Map();
	// the versions of a doc page, by `${vaultId}|${docPageId}`: { state, stamp, versionList }, the newest first
	versionByKey = new Map();
	// by `${vaultId}|${docPageId}|${version}|${path}`: { state, itemList }; a version never changes
	versionFileByKey = new Map();
	// the doc page whose Versions view walks the files of a version: { vaultId, docPageId } | null, and
	// where it is in them (versionNav.pathCurrent): "/" every version, "/2" version 2, "/2/doc" a folder of it
	versionOpen = null;
	versionNav = new PathNavStore({ path: '/' });
	// what a root shows below its facts: its files, its model, its snapshots
	rootView = 'file';
	// which doc pages a vault lists: those in use, the archive, the trash
	docPageStateView = 'active';
	// what a template shows below its facts: what an instance gets, who may use it, its versions, what was made of it
	templateView = 'check';

	constructor() {
		super({ consumer: CONSUMER, apiCreate: vaultApiCreate, metadataKey: 'remoteVault', actionLabelByKind: ACTION_LABEL_BY_KIND });
		storeObservableMake(this, VaultStore, {
			...Object.fromEntries(READ_METHOD_LIST.map((name) => [name, false])),
			fileListByKey: observable.shallow, modelByKey: observable.shallow, snapshotFileByKey: observable.shallow,
			templateCheckByKey: observable.shallow, versionByKey: observable.shallow, versionFileByKey: observable.shallow, versionOpen: observable.ref, versionNav: observable.ref,
		});
	}

	resourceClear() {
		this.fileListByKey.clear();
		this.modelByKey.clear();
		this.snapshotFileByKey.clear();
		this.templateCheckByKey.clear();
		this.versionByKey.clear();
		this.versionFileByKey.clear();
		this.versionOpen = null;
		this.versionNav = new PathNavStore({ path: '/' });
	}

	actionResultPlaceGet(action) {
		const target = action.target ?? {};
		if (action.kind === 'snapshotCreate' && action.result?.snapshotId) return vaultPlaceBuild(target.vaultId, 'snapshot', action.result.snapshotId);
		if ((action.kind === 'fileImport' || action.kind === 'snapshotRestore' || action.kind === 'templateInstantiate') && this.rootGet(target.vaultId, target.id)) return rootPlaceBuild(target.vaultId, target.rootKind, target.id);
		if (action.kind === 'templateFreeze' && this.templateGet(target.id)) return templatePlaceBuild(target.id);
		if ((action.kind === 'versionFreeze' || action.kind === 'versionPush') && this.rootGet(target.vaultId, target.id)) return rootPlaceBuild(target.vaultId, 'docPage', target.id);
		return '';
	}

	// ---------------------------------------------------------------- what it holds

	get vaultList() { return this.overview?.vaultList ?? []; }
	get snapshotList() { return this.overview?.snapshotList ?? []; }

	// the doc pages and the workspaces as what they have in common: a root, named by one id
	get rootList() {
		return ROOT_KIND_LIST.flatMap((kind) => (this.overview?.[`${kind.id}List`] ?? []).map((row) => ({ ...row, kind: kind.id, rootId: row[kind.idKey] })));
	}

	vaultGet(vaultId) { return this.vaultList.find((vault) => vault.vaultId === vaultId); }
	rootGet(vaultId, rootId) { return this.rootList.find((root) => root.vaultId === vaultId && root.rootId === rootId); }
	rootListOf(vaultId, kind) { return this.rootList.filter((root) => root.vaultId === vaultId && root.kind === kind); }
	// the doc pages of a vault filed in one place: active, archived, trashed
	docPageListFiled(vaultId, state) { return this.rootListOf(vaultId, 'docPage').filter((root) => rootStateGet(root) === state); }
	snapshotGet(vaultId, snapshotId) { return this.snapshotList.find((snapshot) => snapshot.vaultId === vaultId && snapshot.snapshotId === snapshotId); }
	snapshotListOf(vaultId) { return this.snapshotList.filter((snapshot) => snapshot.vaultId === vaultId); }
	snapshotListOfRoot(vaultId, rootId) { return this.snapshotList.filter((snapshot) => snapshot.vaultId === vaultId && snapshot.source?.rootId === rootId); }
	workspaceListMounting(vaultId, docPageId) {
		return this.rootListOf(vaultId, 'workspace').filter((workspace) => workspace.mountList.some((mount) => mount.docPageId === docPageId));
	}

	// ------------------------------------------------------------------- templates

	// the templates of the account, then those of other accounts offered to it
	get templateList() { return this.overview?.templateList ?? []; }

	templateGet(templateId) { return this.templateList.find((template) => template.templateId === templateId); }

	// the template a root says it was made of, while the account still finds it
	templateOfRootGet(root) { return root?.from?.templateId ? this.templateGet(root.from.templateId) : undefined; }

	// the instances the account made of a template: its roots that say it, the main root of each
	instanceListOf(templateId) {
		return this.rootList.filter((root) => root.from?.templateId === templateId && root.from?.instanceId === root.rootId);
	}

	// why a template takes no change now, in words ('' : it does): an action freezes it
	templateBusyReasonGet(template) {
		return template && this.actionOpenOf('template', template.templateId) ? 'A version of this template is being frozen' : '';
	}

	// what a template of a root would hold (its check), read once per revision of the root
	templateCheckGet(vaultId, rootId) {
		return this.rootRead(this.templateCheckByKey, `${vaultId}|${rootId}`, vaultId, rootId, () => this.api.templateCheck({ vaultId, rootId }), (data) => ({ check: data.check }));
	}

	// why a root takes no change now, in words ('' : it does): it is being removed, or an action works on it
	rootBusyReasonGet(root) {
		if (!root) return '';
		const word = ROOT_KIND_BY_ID[root.kind].one;
		if (root.status === 'removing') return `The ${word} is being removed`;
		const action = this.actionOpenOf('root', root.rootId);
		return action ? `An action is at work on this ${word} (${this.actionLabelGet(action.kind).toLowerCase()})` : '';
	}

	// why the files of a root are not changed now, in words ('' : they are): it is busy, or it is a
	// doc page filed in the archive or in the trash. a snapshot of it is still taken
	rootFileLockReasonGet(root) {
		return this.rootBusyReasonGet(root) || (root ? DOC_PAGE_STATE_BY_ID[rootStateGet(root)].lock : '');
	}

	limitGet(name, valueDefault) {
		return Number(this.service.data?.limit?.[name]) || valueDefault;
	}

	// ------------------------------------------------------- read per place, once

	// one read of a root kept by its key with the revision the root was at when it was asked: asked
	// again once the root is at another one, what was read before shown meanwhile
	rootRead(map, key, vaultId, rootId, call, pick) {
		const revision = this.rootGet(vaultId, rootId)?.revision ?? -1;
		const read = map.get(key);
		if (!read || (read.state !== 'loading' && read.revision !== revision)) {
			this.readLater(`${key}|${revision}`, async () => {
				if (map.get(key)?.state === 'loading') return;
				runInAction(() => map.set(key, { ...(map.get(key) ?? {}), state: 'loading', revision }));
				const result = await call();
				runInAction(() => map.set(key, result.code === 0 ? { state: 'ready', revision, ...pick(result.data) } : { state: 'error', revision, code: result.code, message: result.message }));
			});
		}
		return read ?? READ_LOADING;
	}

	fileListGet(vaultId, rootId, path) {
		return this.rootRead(this.fileListByKey, `${vaultId}|${rootId}|${path}`, vaultId, rootId, () => this.api.fileList({ vaultId, rootId, path }), (data) => ({ itemList: data.itemList }));
	}

	modelGet(vaultId, rootId) {
		return this.rootRead(this.modelByKey, `${vaultId}|${rootId}`, vaultId, rootId, () => this.api.modelGet({ vaultId, rootId }), (data) => ({ model: data.model }));
	}

	snapshotFileListGet(vaultId, snapshotId, path) {
		const key = `${vaultId}|${snapshotId}|${path}`;
		const read = this.snapshotFileByKey.get(key);
		if (!read) this.readLater(`snapshot|${key}`, () => this.readInto(this.snapshotFileByKey, key, () => this.api.snapshotFileList({ vaultId, snapshotId, path }), (data) => ({ itemList: data.itemList })));
		return read ?? READ_LOADING;
	}

	// ---------------------------------------------------------------------- versions

	// the versions of a doc page, the newest first: read again once the doc page says another state
	// of its versions (a freeze or a push raises the latest; a change of its files the revision)
	versionListGet(vaultId, docPageId) {
		const root = this.rootGet(vaultId, docPageId);
		const version = root?.version ?? {};
		const stamp = `${root?.revision ?? -1}|${version.last ?? 0}|${version.at ?? 0}|${version.isChanged ? 1 : 0}`;
		return this.stampRead('versionList', this.versionByKey, `${vaultId}|${docPageId}`, stamp, () => this.api.versionList({ vaultId, docPageId }), (data) => ({ versionList: data.versionList }));
	}

	// asked again after a change the doc page does not say (a note, a version removed)
	versionListRead(vaultId, docPageId) {
		const key = `${vaultId}|${docPageId}`;
		const stamp = this.versionByKey.get(key)?.stamp;
		return this.readInto(this.versionByKey, key, () => this.api.versionList({ vaultId, docPageId }), (data) => ({ versionList: data.versionList, stamp }));
	}

	versionFileListGet(vaultId, docPageId, version, path) {
		const key = `${vaultId}|${docPageId}|${version}|${path}`;
		const read = this.versionFileByKey.get(key);
		if (!read) this.readLater(`versionFile|${key}`, () => this.readInto(this.versionFileByKey, key, () => this.api.versionFileList({ vaultId, docPageId, version, path }), (data) => ({ itemList: data.itemList })));
		return read ?? READ_LOADING;
	}

	// the files of a version shown at the Versions view of its doc page: { vaultId, docPageId, version,
	// pathList } (the folder of it); null: every version again. Another doc page starts a history of its own
	versionOpenSet(open) {
		if (!open) {
			this.versionNav.go(this.versionNav.pathCurrent, '/');
			return;
		}
		if (this.versionOpen?.vaultId !== open.vaultId || this.versionOpen?.docPageId !== open.docPageId) {
			this.versionOpen = { vaultId: open.vaultId, docPageId: open.docPageId };
			this.versionNav = new PathNavStore({ path: '/' });
		}
		this.versionNav.go(this.versionNav.pathCurrent, `/${[open.version, ...(open.pathList ?? [])].join('/')}`);
	}

	// where the Versions view of a doc page is: { version, pathList }; version 0: the list of every version
	versionPlaceOf(vaultId, docPageId) {
		if (this.versionOpen?.vaultId !== vaultId || this.versionOpen?.docPageId !== docPageId) return { version: 0, pathList: [] };
		const [first, ...pathList] = this.versionNav.pathCurrent.split('/').filter(Boolean);
		return { version: Number(first) || 0, pathList };
	}

	// the tree of paths the bar of the files of a version walks (PathNav.js of cloud-dev-vis)
	versionNavProviderBuild(vaultId, docPageId) {
		const versionListOf = () => this.versionByKey.get(`${vaultId}|${docPageId}`)?.versionList;
		return {
			root: '/',
			isFound: (path) => {
				const [first] = path.split('/').filter(Boolean);
				if (!first) return true;
				const versionList = versionListOf();
				return !versionList || versionList.some((one) => String(one.version) === first);
			},
			labelGet: (path) => {
				const partList = path.split('/').filter(Boolean);
				if (partList.length === 0) return 'Versions';
				return partList.length === 1 ? `Version ${partList[0]}` : partList[partList.length - 1];
			},
			childListGet: (path) => {
				const [first, ...rest] = path.split('/').filter(Boolean);
				if (!first) return (versionListOf() ?? []).map((one) => ({ path: `/${one.version}`, label: `Version ${one.version}`, description: one.note }));
				// the folders below, as far as this folder was read already
				const read = this.versionFileByKey.get(`${vaultId}|${docPageId}|${first}|${rest.join('/')}`);
				return (read?.itemList ?? []).filter((item) => item.kind === 'dir').map((item) => ({ path: `${path}/${item.name}`, label: item.name }));
			},
		};
	}

	// ------------------------------------------------------------------------- keys
	//
	// a push key lets the command line of react-doc push versions as the account. The list, its
	// dialogs and the reads are the kit's (RemoteKey.jsx, the store below this one); here: what a
	// key of the vault opens, in its words, and what a desk runs with one

	// the name of a vault or a doc page the account holds, by its id ('' : none now)
	nameGet(kind, id) {
		if (kind === 'vault') return this.vaultGet(id)?.name ?? '';
		return this.rootList.find((root) => root.kind === 'docPage' && root.rootId === id)?.name ?? '';
	}

	keyGrantText(grant) {
		return keyGrantTextGet(grant, (kind, id) => this.nameGet(kind, id));
	}

	// the keys that push versions of a doc page: those naming it, and those of its whole vault
	keyListOfDocPage(vaultId, docPageId) {
		return (this.keyRead?.keyList ?? []).filter((key) => (key.grantList ?? []).some((grant) => grant.vaultId === vaultId && (!grant.docPageId || grant.docPageId === docPageId)));
	}

	// a push key made from a doc page: its name given, what it opens picked (that doc page, or its whole vault)
	pushKeyNew(root) {
		const nameList = (this.keyRead?.keyList ?? []).map((key) => key.name);
		this.dialogOpen({
			kind: 'keyNew', title: 'New push key', nameStart: keyNameNext(`Push key of ${root.name}`, nameList),
			choiceList: pushKeyChoiceListBuild(this.vaultGet(root.vaultId), root), vaultId: root.vaultId, docPageId: root.rootId,
		});
		// the names of the keys there are, for the next free name, when they were not read yet
		if (!this.keyRead) void this.keyListRead();
	}

	// what the token dialog tells a desk: where its folder is pushed, the key, a push
	pushKeyUseGet(dialog) {
		return {
			title: 'Then, in the folder of the doc page on your desk',
			lineList: pushLineListBuild({ url: this.url, vaultId: dialog.vaultId, docPageId: dialog.docPageId }),
			note: '"react-doc remote key" reads the token from its input: paste it, then Enter and Ctrl-D. Where the folder is pushed and its key are kept on this desk only, never in the folder. A job of a ci names REACT_DOC_REMOTE_URL, REACT_DOC_REMOTE_VAULT, REACT_DOC_REMOTE_DOC_PAGE and REACT_DOC_REMOTE_KEY instead.',
		};
	}

	// ------------------------------------------------------------------------ writes
	//
	// asked from a dialog or beside a field (isQuiet): whoever asked says what was refused

	vaultCreate() { return this.write(() => this.api.vaultCreate({})); }
	vaultMetaSet(vaultId, patch) { return this.write(() => this.api.vaultMetaSet({ vaultId, ...patch }), { isQuiet: true }); }
	vaultDelete(vaultId) { return this.write(() => this.api.vaultDelete({ vaultId }), { isQuiet: true }); }

	rootCreate(kind, vaultId) {
		return this.write(() => (kind === 'workspace' ? this.api.workspaceCreate({ vaultId }) : this.api.docPageCreate({ vaultId })));
	}

	rootMetaSet(root, patch) {
		const args = { vaultId: root.vaultId, [ROOT_KIND_BY_ID[root.kind].idKey]: root.rootId, ...patch };
		return this.write(() => (root.kind === 'workspace' ? this.api.workspaceMetaSet(args) : this.api.docPageMetaSet(args)), { isQuiet: true });
	}

	rootDelete(root) {
		const args = { vaultId: root.vaultId, [ROOT_KIND_BY_ID[root.kind].idKey]: root.rootId };
		return this.write(() => (root.kind === 'workspace' ? this.api.workspaceDelete(args) : this.api.docPageDelete(args)), { isQuiet: true, done: `${root.name} is being removed.` });
	}

	// where a doc page is filed: active, archived, trashed
	docPageStateSet(root, state) {
		return this.write(() => this.api.docPageStateSet({ vaultId: root.vaultId, docPageId: root.rootId, state }), { done: `${root.name} ${STATE_DONE_BY_ID[state]}.` });
	}

	// the mounts of a workspace in their new order; revisionBase: the mounts the page changed
	mountSet(workspace, mountList) {
		return this.write(() => this.api.workspaceMountSet({
			vaultId: workspace.vaultId, workspaceId: workspace.rootId, revisionBase: workspace.mountRevision,
			mountList: mountList.map((mount) => ({ alias: mount.alias, docPageId: mount.docPageId })),
		}));
	}

	// one change list of a root: applied whole, or not at all
	fileChange(vaultId, rootId, changeList, option = {}) {
		return this.write(() => this.api.fileChange({ vaultId, rootId, changeList }), { isQuiet: true, ...option });
	}

	// a file or a folder removed, or moved. one change when the service takes it as one (one
	// revision); a folder of more files than one change list touches (limit changeFileCountMax) is
	// sent file by file, in lists of at most that many, one after the other, the note line saying
	// how far it is. it stops at the first refusal and says what was done and what was not: every
	// file is then whole at one of the two states, and asking again goes on.
	//   change: { op: 'delete', path } | { op: 'move', from, to }
	//   fileCount: how many files it is, as its row says (1: a file)
	async pathChange(vaultId, rootId, change, fileCount = 1) {
		const path = change.op === 'move' ? change.from : change.path;
		const limit = this.limitGet('changeFileCountMax', CHANGE_FILE_COUNT_DEFAULT);
		if (fileCount <= limit) return this.fileChange(vaultId, rootId, [change]);
		// a folder too large for one list: every file below it, as it is now
		const deep = await this.api.fileList({ vaultId, rootId, path, isDeep: 'true' });
		if (deep.code !== 0) return deep;
		const fileList = deep.data.fileList;
		const word = change.op === 'move' ? 'moving' : 'removing';
		const total = fileList.length;
		let doneCount = 0;
		runInAction(() => { this.busyCount += 1; });
		try {
			for (let index = 0; index < total; index += limit) {
				this.noteSet(`${word} ${path}: ${doneCount} of ${total} files`);
				const changeList = fileList.slice(index, index + limit).map((file) => (
					change.op === 'move' ? { op: 'move', from: file.path, to: `${change.to}${file.path.slice(path.length)}` } : { op: 'delete', path: file.path, hashBase: file.hash }
				));
				const result = await this.api.fileChange({ vaultId, rootId, changeList });
				if (result.code !== 0) {
					const message = `${doneCount} of ${total} files of ${path} were ${change.op === 'move' ? 'moved' : 'removed'}, the rest is as it was: ${result.message}`;
					this.noteSet(message, true);
					return { code: result.code, message, data: { ...(result.data ?? {}), doneCount, total } };
				}
				doneCount += changeList.length;
			}
			this.noteSet(`${change.op === 'move' ? 'Moved' : 'Removed'} ${path}: ${total} files, in ${Math.ceil(total / limit)} parts.`);
			return { code: 0, message: '', data: { doneCount, total } };
		} finally {
			runInAction(() => { this.busyCount -= 1; });
			await this.overviewRead();
		}
	}

	// files of this machine put into a folder of a root: each sent as an upload, then written at
	// {dir}/{its name} on the condition that nothing is there. answers how many were written, and
	// what was refused of the others
	async fileListUpload(vaultId, rootId, dir, fileList) {
		const refusalList = [];
		let writtenCount = 0;
		runInAction(() => { this.busyCount += 1; });
		for (const [index, file] of fileList.entries()) {
			this.noteSet(`sending ${file.name} (${index + 1} of ${fileList.length})`);
			const path = dir ? `${dir}/${file.name}` : file.name;
			const sent = await this.api.uploadSend(file);
			const result = sent.code === 0 ? await this.api.fileChange({ vaultId, rootId, changeList: [{ op: 'write', path, uploadId: sent.data.uploadId, hashBase: '' }] }) : sent;
			if (result.code === 0) writtenCount += 1;
			else refusalList.push(`${file.name}: ${result.message}`);
		}
		runInAction(() => { this.busyCount -= 1; });
		if (refusalList.length) this.noteSet(`${writtenCount} of ${fileList.length} written. ${refusalList.join('; ')}`, true);
		else this.noteSet(fileList.length === 1 ? `${pathName(fileList[0].name)} is written.` : `${writtenCount} files are written.`);
		await this.overviewRead();
		return { code: refusalList.length ? -1 : 0, message: refusalList.join('; '), data: { writtenCount } };
	}

	// the zip of a folder of a desk, sent and then written into a root by an action
	async zipImport(vaultId, rootId, file, mode) {
		const sent = await this.api.uploadSend(file, 'application/zip');
		if (sent.code !== 0) return sent;
		return this.write(() => this.api.fileImport({ vaultId, rootId, uploadId: sent.data.uploadId, mode }), { isQuiet: true, done: 'The zip is being imported.' });
	}

	snapshotCreate(root) {
		return this.write(() => this.api.snapshotCreate({ vaultId: root.vaultId, rootId: root.rootId }), { done: `A snapshot of ${root.name} is being taken.` });
	}

	snapshotRestore(snapshot, rootId) {
		return this.write(() => this.api.snapshotRestore({ vaultId: snapshot.vaultId, snapshotId: snapshot.snapshotId, rootId }), { isQuiet: true, done: 'The snapshot is being restored.' });
	}

	snapshotMetaSet(snapshot, patch) {
		return this.write(() => this.api.snapshotMetaSet({ vaultId: snapshot.vaultId, snapshotId: snapshot.snapshotId, ...patch }), { isQuiet: true });
	}

	snapshotDelete(snapshot) {
		return this.write(() => this.api.snapshotDelete({ vaultId: snapshot.vaultId, snapshotId: snapshot.snapshotId }), { isQuiet: true });
	}

	snapshotDownload(snapshot) { return this.download(() => this.api.snapshotUrl({ vaultId: snapshot.vaultId, snapshotId: snapshot.snapshotId })); }
	fileDownload(vaultId, rootId, path) { return this.download(() => this.api.fileUrl({ vaultId, rootId, path })); }

	// ------------------------------------------------------------- writes of templates

	templateCreate(root, patch) {
		return this.write(() => this.api.templateCreate({ vaultId: root.vaultId, rootId: root.rootId, ...patch }), { isQuiet: true, done: `A template of ${root.name} is being frozen.` });
	}

	templateVersionCreate(template) {
		return this.write(() => this.api.templateVersionCreate({ templateId: template.templateId }), { done: `A new version of ${template.name} is being frozen.` });
	}

	templateMetaSet(template, patch) {
		return this.write(() => this.api.templateMetaSet({ templateId: template.templateId, ...patch }), { isQuiet: true });
	}

	// who may make an instance, and how many one account may hold: the whole of it with every change
	templateAccessSet(template, use) {
		return this.write(() => this.api.templateAccessSet({ templateId: template.templateId, use }));
	}

	templateDelete(template) {
		return this.write(() => this.api.templateDelete({ templateId: template.templateId }), { isQuiet: true });
	}

	// an instance of a template, made in the default vault of the account unless one is named
	templateInstantiate(template, patch = {}) {
		return this.write(() => this.api.templateInstantiate({ templateId: template.templateId, ...patch }), { isQuiet: true, done: `Your own ${template.name} is being made.` });
	}

	// --------------------------------------------------------------- writes of versions

	// what a doc page holds now, frozen as its next version (a note is given after, from its menu)
	versionCreate(root) {
		return this.write(() => this.api.versionCreate({ vaultId: root.vaultId, docPageId: root.rootId }), { done: `Version ${(root.version?.last ?? 0) + 1} of ${root.name} is being frozen.` });
	}

	async versionMetaSet(version, note) {
		const result = await this.write(() => this.api.versionMetaSet({ vaultId: version.vaultId, docPageId: version.docPageId, version: version.version, note }), { isQuiet: true });
		if (result.code === 0) await this.versionListRead(version.vaultId, version.docPageId);
		return result;
	}

	async versionDelete(version) {
		const result = await this.write(() => this.api.versionDelete({ vaultId: version.vaultId, docPageId: version.docPageId, version: version.version }), { isQuiet: true, done: `Version ${version.version} is removed, with its zip.` });
		if (result.code === 0) {
			const place = this.versionPlaceOf(version.vaultId, version.docPageId);
			if (place.version === version.version) this.versionOpenSet(null);
			await this.versionListRead(version.vaultId, version.docPageId);
		}
		return result;
	}

	// the zip of a version, saved by the browser
	versionDownload(version) { return this.download(() => this.api.versionUrl({ vaultId: version.vaultId, docPageId: version.docPageId, version: version.version })); }

	rootViewSet(view) { this.rootView = view; }
	templateViewSet(view) { this.templateView = view; }
	docPageStateViewSet(state) { this.docPageStateView = state; }
}
