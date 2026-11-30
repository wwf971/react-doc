import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
	Archive, ArchiveRestore, Camera, CopyPlus, Download, FileArchive, FolderInput, FolderOpen, KeyRound, LayoutTemplate, MessageSquareText, Pencil, Snowflake, StickyNote, Trash2,
	Undo2,
} from 'lucide-react';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { docMenuEntryBuild, docMenuSeparatorBuild, timeTextDisplay } from '@wwf971/react-doc';
import { ActionLogPopup, ConfirmForm, FieldForm, RemoteMenu, RemotePopup } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { KeyDialog, keyMenuBuild } from '../../../console/comp-mdx/kit/RemoteKey.jsx';
import { CellTwoLine, Fact, FactGrid } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import {
	IMPORT_MODE_LIST, ROOT_KIND_BY_ID, TEMPLATE_AUDIENCE_BY_ID, contentTypeText, countText, hashShort, isImageType, mountedByText, pathJoin, pathName,
	pathProblemGet, rootPlaceBuild, rootStateBeforeGet, rootStateGet, sizeText, templateHeadGet, templatePlaceBuild, templateUseReasonGet, vaultPlaceBuild,
	versionFreezeReasonGet, versionRemoveReasonGet,
} from './vault-format.js';
import { snapshotLabelGet } from './VaultNav.js';
import { mountAliasNext } from './VaultPlaceFolder.jsx';
import { TemplateCheckView } from './VaultPlaceTemplate.jsx';
import { DocPageStateBadge } from './VaultPlaceTop.jsx';

// What opens over the console: the menu of a thing (its ⋯ and a right click), and the dialogs: the
// one field a thing is named, noted or moved with, the question before a removal or a restore, the
// zip of an import, a file read and changed, the history of where a doc page was filed, the log of
// an action, a template made of a root (with the check of what it would hold), an instance made of a
// template. A doc page is filed from its menu (Archive, Move to trash, Unarchive, Restore), and
// removed for good from the trash only. A form is never part of a
// place: it opens here, from the thing it is about. The frame of a dialog, the form of one field,
// the question and the log of an action are those of every console (remote-console:
// RemoteDialog.jsx); here: what a vault service offers.

// ------------------------------------------------------------------------------- menus

export function VaultMenu({ store, go }) {
	return <RemoteMenu store={store} go={go} build={menuBuild} />;
}

function menuBuild(store, menu, go) {
	if (menu.kind === 'vault') {
		const vault = store.vaultGet(menu.id);
		const holdCount = (vault?.docPageCount ?? 0) + (vault?.workspaceCount ?? 0) + (vault?.snapshotCount ?? 0);
		return {
			itemList: [
				docMenuEntryBuild('rename', Pencil, 'Rename…'),
				docMenuEntryBuild('note', StickyNote, 'Note…'),
				docMenuSeparatorBuild('rule'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', {
					// the default vault of an account is never removed, whatever it holds
					reason: vault?.isDefault ? 'This is the default vault of the account: every account keeps one, so it is not removed'
						: holdCount ? `The vault holds doc pages, workspaces or snapshots: remove them first${vault?.docPageTrashedCount ? ` (${countText(vault.docPageTrashedCount, 'doc page is', 'doc pages are')} in its trash)` : ''}` : '',
					isDanger: true,
				}),
			],
			act: {
				rename: () => store.dialogOpen({ kind: 'rename', thing: 'vault', vaultId: menu.id, name: vault?.name ?? '' }),
				note: () => store.dialogOpen({ kind: 'note', thing: 'vault', vaultId: menu.id, note: vault?.note ?? '' }),
				remove: () => store.dialogOpen({ kind: 'remove', thing: 'vault', vaultId: menu.id, label: vault?.name ?? '', says: 'It holds nothing, and nothing else is removed with it.' }),
			},
		};
	}
	if (menu.kind === 'root') {
		const root = store.rootGet(menu.vaultId, menu.id);
		const busy = store.rootBusyReasonGet(root);
		const isRemoving = root?.status === 'removing';
		const isDocPage = root?.kind === 'docPage';
		const state = rootStateGet(root);
		// which workspaces mount it, by name: why it is not moved to the trash
		const held = isDocPage ? mountedByText(store.workspaceListMounting(menu.vaultId, menu.id).map((workspace) => workspace.name)) : '';
		// a root that is being removed, and whose action is gone, is removed again
		const removeReason = isRemoving ? (store.actionOpenOf('root', menu.id) ? busy : '') : busy || held;
		const entry = {
			rename: docMenuEntryBuild('rename', Pencil, 'Rename…', { reason: isRemoving ? busy : '' }),
			note: docMenuEntryBuild('note', StickyNote, 'Note…', { reason: isRemoving ? busy : '' }),
			snapshot: docMenuEntryBuild('snapshot', Camera, 'Snapshot now', { reason: busy, title: 'Keep its files as they are now, as one zip' }),
			import: docMenuEntryBuild('import', FileArchive, 'Import a zip…', { reason: store.rootFileLockReasonGet(root) }),
			template: docMenuEntryBuild('template', LayoutTemplate, 'Make a template…', { reason: busy, title: isDocPage ? 'Freeze this doc page so that accounts make their own of it' : 'Freeze this workspace and the doc pages it mounts so that accounts make their own of it' }),
			freeze: docMenuEntryBuild('freeze', Snowflake, 'Freeze a version', { reason: busy || versionFreezeReasonGet(root), title: 'Keep what it holds now as its next version: never changed after' }),
			pushKey: docMenuEntryBuild('pushKey', KeyRound, 'New push key…', { reason: store.keyReasonGet(), title: 'A key for a desk: the command line of react-doc pushes versions of it with it' }),
			rule: docMenuSeparatorBuild('rule'),
			archive: docMenuEntryBuild('archive', Archive, 'Archive', { reason: busy, title: 'Keep it as it is: it is still read, and its files are not changed' }),
			unarchive: docMenuEntryBuild('unarchive', ArchiveRestore, 'Unarchive', { reason: busy, title: 'Among the doc pages in use again: its files are changed again' }),
			trash: docMenuEntryBuild('trash', Trash2, 'Move to trash', { reason: busy || held, title: 'It stays in the trash until it is restored or deleted for good' }),
			restore: docMenuEntryBuild('restore', Undo2, 'Restore', { reason: busy, title: rootStateBeforeGet(root) === 'archived' ? 'Back into the archive, where it was filed before' : 'Among the doc pages in use again' }),
			remove: docMenuEntryBuild('remove', Trash2, isDocPage ? 'Delete for good…' : 'Remove…', { reason: removeReason, isDanger: true }),
		};
		// a workspace is removed from its menu; a doc page is filed there, and deleted for good from
		// the trash only (or again, when its removal was left unfinished)
		const idList = !isDocPage ? ['rename', 'note', 'snapshot', 'import', 'template', 'rule', 'remove']
			: isRemoving ? ['rename', 'note', 'snapshot', 'import', 'rule', 'remove']
				: state === 'trashed' ? ['restore', 'snapshot', 'rule', 'remove']
					: ['rename', 'note', 'snapshot', 'freeze', 'pushKey', 'import', 'template', 'rule', state === 'archived' ? 'unarchive' : 'archive', 'trash'];
		return {
			itemList: idList.map((id) => entry[id]),
			act: {
				rename: () => store.dialogOpen({ kind: 'rename', thing: 'root', vaultId: menu.vaultId, id: menu.id, name: root?.name ?? '' }),
				note: () => store.dialogOpen({ kind: 'note', thing: 'root', vaultId: menu.vaultId, id: menu.id, note: root?.note ?? '' }),
				snapshot: () => void store.snapshotCreate(root),
				import: () => store.dialogOpen({ kind: 'import', vaultId: menu.vaultId, rootId: menu.id }),
				template: () => store.dialogOpen({ kind: 'templateNew', vaultId: menu.vaultId, rootId: menu.id }),
				freeze: () => void store.versionCreate(root),
				pushKey: () => store.pushKeyNew(root),
				archive: () => void store.docPageStateSet(root, 'archived'),
				unarchive: () => void store.docPageStateSet(root, 'active'),
				trash: () => void store.docPageStateSet(root, 'trashed'),
				restore: () => void store.docPageStateSet(root, rootStateBeforeGet(root)),
				remove: () => store.dialogOpen({
					kind: 'remove', thing: 'root', vaultId: menu.vaultId, id: menu.id, label: root?.name ?? '', isForGood: isDocPage,
					says: `Its ${countText(root?.fileCount ?? 0, 'file is', 'files are')} removed with it${isDocPage ? ', and it is not restored afterwards' : ', and the doc pages it mounts are free again'}. The snapshots taken of it stay.`,
				}),
			},
		};
	}
	if (menu.kind === 'template') {
		const template = store.templateGet(menu.id);
		const busy = store.templateBusyReasonGet(template);
		const use = docMenuEntryBuild('use', CopyPlus, 'Make my own…', { reason: templateUseReasonGet(template) });
		const open = docMenuEntryBuild('open', FolderOpen, 'Open');
		const act = {
			open: () => go(templatePlaceBuild(menu.id)),
			use: () => store.dialogOpen({ kind: 'templateInstantiate', templateId: menu.id }),
			rename: () => store.dialogOpen({ kind: 'rename', thing: 'template', id: menu.id, name: template?.name ?? '' }),
			says: () => store.dialogOpen({ kind: 'templateSays', templateId: menu.id, says: template?.says ?? '' }),
			note: () => store.dialogOpen({ kind: 'note', thing: 'template', id: menu.id, note: template?.note ?? '' }),
			version: () => void store.templateVersionCreate(template),
			remove: () => store.dialogOpen({
				kind: 'remove', thing: 'template', id: menu.id, label: template?.name ?? '',
				says: `Its ${countText(template?.versionList?.length ?? 0, 'version is', 'versions are')} removed, and nobody finds it any more. What was made of it stays as it is: an instance is tied to its template by nothing.`,
			}),
		};
		// a template of another account is used, and nothing else
		if (!template?.isOwn) return { itemList: [open, use], act };
		return {
			itemList: [
				open, use,
				docMenuSeparatorBuild('rule'),
				docMenuEntryBuild('rename', Pencil, 'Rename…'),
				docMenuEntryBuild('says', MessageSquareText, 'What it is for…', { title: 'The one line an account reads before it makes its own' }),
				docMenuEntryBuild('note', StickyNote, 'Note…', { title: 'A note of your own: nobody else reads it' }),
				docMenuEntryBuild('version', Snowflake, 'New version', { reason: busy || (template.source && store.rootGet(template.source.vaultId, template.source.rootId) ? '' : 'What it was frozen of is gone'), title: 'Freeze what its source holds now as its next version' }),
				docMenuSeparatorBuild('rule2'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', { reason: busy, isDanger: true }),
			],
			act,
		};
	}
	if (menu.kind === 'templateVersion') {
		const template = store.templateGet(menu.id);
		return {
			itemList: [docMenuEntryBuild('use', CopyPlus, `Make my own of version ${menu.version}…`, { reason: templateUseReasonGet(template) })],
			act: { use: () => store.dialogOpen({ kind: 'templateInstantiate', templateId: menu.id, version: menu.version }) },
		};
	}
	if (menu.kind === 'snapshot') {
		const snapshot = store.snapshotGet(menu.vaultId, menu.id);
		const word = ROOT_KIND_BY_ID[snapshot?.source?.kind]?.one ?? 'root';
		return {
			itemList: [
				docMenuEntryBuild('restore', ArchiveRestore, 'Restore…', { reason: store.rootListOf(menu.vaultId, snapshot?.source?.kind).length ? '' : `The vault has no ${word} to restore it into` }),
				docMenuEntryBuild('download', Download, 'Download the zip'),
				docMenuEntryBuild('note', StickyNote, 'Note…'),
				docMenuSeparatorBuild('rule'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', { isDanger: true }),
			],
			act: {
				restore: () => store.menuOpen({ kind: 'restoreTarget', vaultId: menu.vaultId, id: menu.id, point: menu.point }),
				download: () => void store.snapshotDownload(snapshot),
				note: () => store.dialogOpen({ kind: 'note', thing: 'snapshot', vaultId: menu.vaultId, id: menu.id, note: snapshot?.note ?? '' }),
				remove: () => store.dialogOpen({
					kind: 'remove', thing: 'snapshot', vaultId: menu.vaultId, id: menu.id, label: `the snapshot of ${snapshot ? snapshotLabelGet(snapshot) : ''}`,
					says: `Its zip is removed. The ${word} it was taken of stays as it is.`,
				}),
			},
		};
	}
	if (menu.kind === 'restoreTarget') {
		// which root is made to hold what the snapshot holds: the one it was taken of first
		const snapshot = store.snapshotGet(menu.vaultId, menu.id);
		const source = snapshot?.source ?? {};
		const rootList = store.rootListOf(menu.vaultId, source.kind).sort((a, b) => Number(b.rootId === source.rootId) - Number(a.rootId === source.rootId));
		return {
			itemList: rootList.map((root) => docMenuEntryBuild(root.rootId, null, root.rootId === source.rootId ? `into ${root.name} (it was taken of it)` : `into ${root.name}`, { reason: store.rootFileLockReasonGet(root) })),
			act: Object.fromEntries(rootList.map((root) => [root.rootId, () => store.dialogOpen({ kind: 'restore', vaultId: menu.vaultId, snapshotId: menu.id, rootId: root.rootId })])),
		};
	}
	if (menu.kind === 'file') {
		const root = store.rootGet(menu.vaultId, menu.rootId);
		const busy = store.rootFileLockReasonGet(root);
		// a folder of more files than one change list touches is removed or moved in parts
		const partSays = menu.fileCount > store.limitGet('changeFileCountMax', 40) ? ` It is more than one change takes (${store.limitGet('changeFileCountMax', 40)} files), so it is done in parts, one after the other: the line under the bar says how far it is.` : '';
		const open = menu.isDir
			? () => go(rootPlaceBuild(menu.vaultId, root.kind, menu.rootId, menu.path.split('/')))
			: () => store.dialogOpen({ kind: 'file', vaultId: menu.vaultId, rootId: menu.rootId, path: menu.path });
		return {
			itemList: [
				docMenuEntryBuild('open', FolderOpen, 'Open'),
				...(menu.isDir ? [] : [docMenuEntryBuild('download', Download, 'Download')]),
				docMenuEntryBuild('move', FolderInput, 'Rename or move…', { reason: busy }),
				docMenuSeparatorBuild('rule'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', { reason: busy, isDanger: true }),
			],
			act: {
				open,
				download: () => void store.fileDownload(menu.vaultId, menu.rootId, menu.path),
				move: () => store.dialogOpen({ kind: 'fileMove', vaultId: menu.vaultId, rootId: menu.rootId, path: menu.path, isDir: menu.isDir, fileCount: menu.fileCount, partSays }),
				remove: () => store.dialogOpen({
					kind: 'remove', thing: 'file', vaultId: menu.vaultId, rootId: menu.rootId, path: menu.path, label: menu.path, fileCount: menu.fileCount,
					says: menu.isDir ? `The folder is removed with the ${countText(menu.fileCount, 'file', 'files')} below it. A snapshot taken before still holds them.${partSays}` : 'A snapshot taken before still holds it.',
				}),
			},
		};
	}
	if (menu.kind === 'version') {
		const version = versionOf(store, menu.vaultId, menu.id, menu.version);
		return {
			itemList: [
				docMenuEntryBuild('open', FolderOpen, 'Its files'),
				docMenuEntryBuild('download', Download, 'Download the zip'),
				docMenuEntryBuild('note', StickyNote, 'Note…'),
				docMenuSeparatorBuild('rule'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', { reason: version ? versionRemoveReasonGet(version) : 'It is gone meanwhile', isDanger: true }),
			],
			act: {
				open: () => store.versionOpenSet({ vaultId: menu.vaultId, docPageId: menu.id, version: menu.version, pathList: [] }),
				download: () => void store.versionDownload(version),
				note: () => store.dialogOpen({ kind: 'note', thing: 'version', vaultId: menu.vaultId, id: menu.id, version: menu.version, note: version?.note ?? '' }),
				remove: () => store.dialogOpen({
					kind: 'remove', thing: 'version', vaultId: menu.vaultId, id: menu.id, version: menu.version, label: `version ${menu.version} of ${store.rootGet(menu.vaultId, menu.id)?.name ?? 'the doc page'}`,
					says: 'Its zip is removed, and it is not made again: a deployment that names it says so at its check. The doc page and its other versions stay.',
				}),
			},
		};
	}
	if (menu.kind === 'key') {
		// what a key opens is a place too: the doc page it names, or the vault of a key of a whole vault
		const key = (store.keyRead?.keyList ?? []).find((one) => one.keyId === menu.id);
		const grant = key?.grantList?.[0];
		const openList = [];
		if (grant?.docPageId && store.rootGet(grant.vaultId, grant.docPageId)) openList.push({ id: 'open', Icon: FolderOpen, label: `Open ${store.nameGet('docPage', grant.docPageId)}`, act: () => go(rootPlaceBuild(grant.vaultId, 'docPage', grant.docPageId)) });
		else if (grant?.vaultId && !grant.docPageId && store.vaultGet(grant.vaultId)) openList.push({ id: 'open', Icon: FolderOpen, label: `Open ${store.nameGet('vault', grant.vaultId)}`, act: () => go(vaultPlaceBuild(grant.vaultId)) });
		return keyMenuBuild(store, menu, openList);
	}
	if (menu.kind === 'keyNewPick') {
		// a push key is made from a doc page: picked here among those in use, vault by vault
		const pageList = store.rootList.filter((root) => root.kind === 'docPage' && rootStateGet(root) !== 'trashed');
		const isVaultSaid = store.vaultList.length > 1;
		return {
			itemList: pageList.map((page) => docMenuEntryBuild(page.rootId, null, isVaultSaid ? `${page.name} · ${store.nameGet('vault', page.vaultId)}` : page.name)),
			act: Object.fromEntries(pageList.map((page) => [page.rootId, () => store.pushKeyNew(page)])),
		};
	}
	if (menu.kind === 'mountAdd') {
		const workspace = store.rootGet(menu.vaultId, menu.id);
		const mountList = workspace?.mountList ?? [];
		// the doc pages in use: one of the archive is not added (one mounted before it was archived stays)
		const pageList = store.docPageListFiled(menu.vaultId, 'active').filter((page) => !mountList.some((mount) => mount.docPageId === page.rootId));
		return {
			itemList: pageList.map((page) => docMenuEntryBuild(page.rootId, null, page.name, { reason: page.status === 'removing' ? 'It is being removed' : '', title: `Mounted as ${mountAliasNext(page, mountList)}: the alias is changed in its row` })),
			act: Object.fromEntries(pageList.map((page) => [page.rootId, () => void store.mountSet(workspace, [...mountList, { alias: mountAliasNext(page, mountList), docPageId: page.rootId }])])),
		};
	}
	return { itemList: [], act: {} };
}

// ----------------------------------------------------------------------------- dialogs

export const VaultDialog = observer(function VaultDialog({ store, go }) {
	const { dialog } = store;
	const kind = dialog?.kind ?? '';
	return (
		<>
			<RemotePopup panelId="remoteVaultRename" title="Rename" isOpen={kind === 'rename'} onClose={store.dialogClose}>
				<RenameForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultNote" title="Note" isOpen={kind === 'note'} onClose={store.dialogClose}>
				<NoteForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultRemove" title={dialog?.isForGood ? 'Delete for good' : 'Remove'} isOpen={kind === 'remove'} onClose={store.dialogClose}>
				<RemoveForm store={store} dialog={dialog} go={go} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultStateHistory" title="Where it was filed" isOpen={kind === 'stateHistory'} onClose={store.dialogClose}>
				<StateHistory store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultRestore" title="Restore a snapshot" isOpen={kind === 'restore'} onClose={store.dialogClose}>
				<RestoreForm store={store} dialog={dialog} go={go} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultImport" title="Import a zip" isOpen={kind === 'import'} onClose={store.dialogClose}>
				<ImportForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultFileNew" title="New file" isOpen={kind === 'fileNew'} onClose={store.dialogClose}>
				<FileNewForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultFileMove" title="Rename or move" isOpen={kind === 'fileMove'} onClose={store.dialogClose}>
				<FileMoveForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultFile" title={kind === 'file' ? pathName(dialog.path) : 'File'} isOpen={kind === 'file'} onClose={store.dialogClose} isWide>
				<FileView key={dialog?.path} store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultTemplateNew" title="Make a template" isOpen={kind === 'templateNew'} onClose={store.dialogClose} isWide>
				<TemplateNewForm store={store} dialog={dialog} go={go} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultTemplateUse" title="Make my own" isOpen={kind === 'templateInstantiate'} onClose={store.dialogClose}>
				<TemplateUseForm store={store} dialog={dialog} go={go} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultTemplateSays" title="What it is for" isOpen={kind === 'templateSays'} onClose={store.dialogClose}>
				<TemplateSaysForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultTemplateCount" title="Instances one account may hold" isOpen={kind === 'templateCount'} onClose={store.dialogClose}>
				<TemplateCountForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteVaultTemplateUseHistory" title="Who could use it" isOpen={kind === 'templateUseHistory'} onClose={store.dialogClose}>
				<TemplateUseHistory store={store} dialog={dialog} />
			</RemotePopup>
			<KeyDialog store={store} panelPrefix="remoteVault" useGet={(dialog) => store.pushKeyUseGet(dialog)} />
			<ActionLogPopup store={store} go={go} panelId="remoteVaultAction" />
		</>
	);
});

// one version of a doc page, as its list was read
function versionOf(store, vaultId, docPageId, version) {
	return store.versionByKey.get(`${vaultId}|${docPageId}`)?.versionList?.find((one) => one.version === version);
}

// the thing a dialog is about, as the store has it now
function thingGet(store, dialog) {
	if (dialog.thing === 'vault') return store.vaultGet(dialog.vaultId);
	if (dialog.thing === 'template') return store.templateGet(dialog.id);
	if (dialog.thing === 'snapshot') return store.snapshotGet(dialog.vaultId, dialog.id);
	if (dialog.thing === 'version') return versionOf(store, dialog.vaultId, dialog.id, dialog.version);
	return store.rootGet(dialog.vaultId, dialog.id);
}

function metaSet(store, dialog, patch) {
	const thing = thingGet(store, dialog);
	if (!thing) return Promise.resolve({ code: -3, message: 'It is gone meanwhile.' });
	if (dialog.thing === 'vault') return store.vaultMetaSet(dialog.vaultId, patch);
	if (dialog.thing === 'template') return store.templateMetaSet(thing, patch);
	if (dialog.thing === 'snapshot') return store.snapshotMetaSet(thing, patch);
	if (dialog.thing === 'version') return store.versionMetaSet(thing, patch.note);
	return store.rootMetaSet(thing, patch);
}

function RenameForm({ store, dialog }) {
	return (
		<FieldForm
			label="Name" valueStart={dialog.name} actionLabel="Rename" onCancel={store.dialogClose}
			note="A name is for a person: nothing is kept under it, so it changes freely."
			onSubmit={async (name) => {
				const result = await metaSet(store, dialog, { name });
				if (result.code === 0) store.dialogClose();
				return result;
			}}
		/>
	);
}

function NoteForm({ store, dialog }) {
	return (
		<FieldForm
			label="Note" valueStart={dialog.note} actionLabel="Save" isEmptyOk onCancel={store.dialogClose}
			onSubmit={async (note) => {
				const result = await metaSet(store, dialog, { note });
				if (result.code === 0) store.dialogClose();
				return result;
			}}
		/>
	);
}

function RemoveForm({ store, dialog, go }) {
	const remove = async () => {
		if (dialog.thing === 'file') {
			const result = await store.pathChange(dialog.vaultId, dialog.rootId, { op: 'delete', path: dialog.path }, dialog.fileCount);
			if (result.code === 0) store.dialogClose();
			return result;
		}
		const thing = thingGet(store, dialog);
		if (!thing) return { code: -3, message: 'It is gone meanwhile.' };
		// a version is taken out of the list of its doc page: the place stays
		if (dialog.thing === 'version') {
			const removed = await store.versionDelete(thing);
			if (removed.code === 0) store.dialogClose();
			return removed;
		}
		const result = dialog.thing === 'vault' ? await store.vaultDelete(dialog.vaultId)
			: dialog.thing === 'template' ? await store.templateDelete(thing)
				: dialog.thing === 'snapshot' ? await store.snapshotDelete(thing) : await store.rootDelete(thing);
		if (result.code === 0) {
			store.dialogClose();
			// the place of what is removed is no place any more: the list it was in
			go(dialog.thing === 'vault' ? '/vault' : dialog.thing === 'template' ? templatePlaceBuild() : vaultPlaceBuild(dialog.vaultId, dialog.thing === 'snapshot' ? 'snapshot' : ROOT_KIND_BY_ID[thing.kind].section));
		}
		return result;
	};
	// a doc page is deleted for good from the trash: said as what it is
	if (dialog.isForGood) return <ConfirmForm what={<>Delete <b>{dialog.label}</b> for good?</>} says={dialog.says} actionLabel="Delete for good" busyLabel="Deleting" onCancel={store.dialogClose} onConfirm={remove} />;
	return <ConfirmForm what={<>Remove <b>{dialog.label}</b>?</>} says={dialog.says} onCancel={store.dialogClose} onConfirm={remove} />;
}

// --------------------------------------------------------------------------- templates

// a template made of a root: what it would hold is shown first (which partitions are copied into
// every instance, which start empty at a space of their own, what is in the way), then it is named
const TemplateNewForm = observer(function TemplateNewForm({ store, dialog, go }) {
	const root = store.rootGet(dialog.vaultId, dialog.rootId);
	const read = root ? store.templateCheckGet(dialog.vaultId, dialog.rootId) : null;
	const [name, nameSet] = useState(root?.name ?? '');
	const [says, saysSet] = useState('');
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	if (!root) return <div className="doc-note" data-error>It is gone meanwhile.</div>;
	const word = ROOT_KIND_BY_ID[root.kind].one;
	const submit = async (event) => {
		event.preventDefault();
		stateSet({ isBusy: true, message: '' });
		const result = await store.templateCreate(root, { name: name.trim(), says: says.trim() });
		if (result.code !== 0) return stateSet({ isBusy: false, message: result.message });
		store.dialogClose();
		return go(templatePlaceBuild(result.data.template.templateId));
	};
	return (
		<form className="doc-auth-form" onSubmit={submit}>
			<div className="doc-console-wrap">
				A template of the {word} <b>{root.name}</b>: what it holds now is frozen, and accounts make their own of it. It is yours alone until you say who may use it.
			</div>
			<div className="remote-vault-check-box">
				{read.state === 'error' ? <div className="doc-note" data-error>{read.message}</div> : null}
				{read.check ? <TemplateCheckView store={store} check={read.check} tableId="templateNewCheck" isCompact /> : read.state === 'error' ? null : <div className="doc-status">Reading what it holds</div>}
			</div>
			<label className="doc-auth-field">
				<span className="doc-auth-field-label">Name</span>
				<input className="doc-auth-input" value={name} spellCheck={false} autoComplete="off" onChange={(event) => nameSet(event.target.value)} />
			</label>
			<label className="doc-auth-field">
				<span className="doc-auth-field-label">What it is for</span>
				<input className="doc-auth-input" value={says} placeholder="one line an account reads before it makes its own" autoComplete="off" onChange={(event) => saysSet(event.target.value)} />
			</label>
			<div className="doc-auth-note">Everything in a partition marked copied goes into every instance: take out of the {word} first what is not meant for others, or keep it at a storage point.</div>
			<div className="doc-auth-message" data-error={state.message ? '' : undefined}>{state.message}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="submit" className="doc-button" data-primary disabled={state.isBusy || !name.trim()}>{state.isBusy ? 'Starting' : 'Make the template'}</button>
			</div>
		</form>
	);
});

// an instance made of a template: what the account gets, said before it is made; then the new
// workspace (or doc page) is opened, while the action fills it
const TemplateUseForm = observer(function TemplateUseForm({ store, dialog, go }) {
	const template = store.templateGet(dialog.templateId);
	const [name, nameSet] = useState('');
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	if (!template) return <div className="doc-note" data-error>The template is gone meanwhile.</div>;
	const version = (template.versionList ?? []).find((one) => one.version === (dialog.version ?? template.version)) ?? templateHeadGet(template);
	const word = ROOT_KIND_BY_ID[template.kind]?.one ?? 'workspace';
	const vault = store.vaultList.find((one) => one.isDefault);
	const check = version?.check;
	const pageCount = (version?.rootList ?? []).filter((root) => root.kind === 'docPage').length - (template.kind === 'docPage' ? 1 : 0);
	const reason = templateUseReasonGet(template);
	const submit = async (event) => {
		event.preventDefault();
		stateSet({ isBusy: true, message: '' });
		const result = await store.templateInstantiate(template, { name: name.trim() || undefined, version: dialog.version });
		if (result.code !== 0) return stateSet({ isBusy: false, message: result.message });
		store.dialogClose();
		const root = result.data[template.kind];
		return go(rootPlaceBuild(root.vaultId, template.kind, root[ROOT_KIND_BY_ID[template.kind].idKey]));
	};
	return (
		<form className="doc-auth-form" onSubmit={submit}>
			<div className="doc-console-wrap">
				A {word} of your own, made of <b>{template.name}</b>{version ? ` (version ${version.version})` : ''}{vault ? <>, in your vault <b>{vault.name}</b></> : null}.
			</div>
			<FactGrid isSingle>
				<Fact label="You get">{template.kind === 'workspace' ? `a workspace and ${countText(Math.max(0, pageCount), 'doc page', 'doc pages')}` : 'a doc page'}{version ? `, ${countText(version.fileCount, 'file', 'files')}` : ''}</Fact>
				<Fact label="Copied into it" title="the items of the partitions kept as files: the same in every instance">{countText(check?.copiedItemCount ?? 0, 'item', 'items')}</Fact>
				<Fact label="Yours alone" title="what is kept at a storage point: each instance has a space of its own there, and starts empty">{check?.ownSpaceCount ? countText(check.ownSpaceCount, 'space of your own', 'spaces of your own') : 'nothing kept elsewhere'}</Fact>
			</FactGrid>
			<label className="doc-auth-field">
				<span className="doc-auth-field-label">Name</span>
				<input className="doc-auth-input" value={name} placeholder={template.name} spellCheck={false} autoComplete="off" onChange={(event) => nameSet(event.target.value)} />
			</label>
			<div className="doc-auth-note">It is an ordinary {word} afterwards: changed, deployed and removed like any other, whatever becomes of the template.</div>
			<div className="doc-auth-message" data-error={state.message || reason ? '' : undefined}>{state.message || reason}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="submit" className="doc-button" data-primary disabled={state.isBusy || Boolean(reason)}>{state.isBusy ? 'Starting' : 'Make my own'}</button>
			</div>
		</form>
	);
});

function TemplateSaysForm({ store, dialog }) {
	return (
		<FieldForm
			label="What it is for" valueStart={dialog.says} actionLabel="Save" isEmptyOk onCancel={store.dialogClose}
			note="One line an account reads in the list of templates, before it makes its own."
			onSubmit={async (says) => {
				const template = store.templateGet(dialog.templateId);
				const result = template ? await store.templateMetaSet(template, { says }) : { code: -3, message: 'The template is gone meanwhile.' };
				if (result.code === 0) store.dialogClose();
				return result;
			}}
		/>
	);
}

function TemplateCountForm({ store, dialog }) {
	const countMax = store.limitGet('templateInstanceCountMax', 1000);
	return (
		<FieldForm
			label="Instances one account may hold" valueStart={String(dialog.count ?? 1)} actionLabel="Set" onCancel={store.dialogClose}
			note={`A whole number from 0 to ${countMax}. It is how many instances of this template one account holds at a time; an account that removes one may make another.`}
			onSubmit={async (text) => {
				const count = Number(text);
				if (!/^\d+$/.test(text) || count > countMax) return { code: -1, message: `A whole number from 0 to ${countMax}.` };
				const template = store.templateGet(dialog.templateId);
				if (!template) return { code: -3, message: 'The template is gone meanwhile.' };
				const use = template.access.use;
				const result = await store.templateAccessSet(template, { audience: use.audience, memberList: use.memberList, roleList: use.roleList, instanceCountMax: count });
				if (result.code === 0) store.dialogClose();
				return result;
			}}
		/>
	);
}

// who could use a template, the latest change first: the audience, when (with its zone) and who set it
const TemplateUseHistory = observer(function TemplateUseHistory({ store, dialog }) {
	const template = store.templateGet(dialog.templateId);
	if (!template) return <div className="doc-note" data-error>The template is gone meanwhile.</div>;
	const account = store.overview?.account;
	const whoGet = (actor) => (actor?.userId && actor.userId === account?.userId ? account.userName || actor.userId : actor?.userId || 'unknown');
	const historyList = [...(template.access?.useHistory ?? [])].reverse();
	return (
		<div className="doc-auth-form">
			<div className="doc-console-wrap">Who could use <b>{template.name}</b>, the latest change first.</div>
			<div className="doc-console-list">
				{historyList.length === 0 ? <div className="doc-console-list-empty">Nothing was kept of it.</div> : null}
				{historyList.map((one, index) => (
					<div key={`${one.time}-${index}`} className="doc-console-list-row" title={one.actor?.clientInstanceId ? `asked by the running page ${one.actor.clientInstanceId}` : undefined}>
						<span className="doc-console-list-index">{historyList.length - index}</span>
						<CellTwoLine
							main={<span className="remote-vault-filed">{TEMPLATE_AUDIENCE_BY_ID[one.audience]?.label ?? one.audience}{index === 0 ? <span className="doc-console-cell-sub">what it is now</span> : null}</span>}
							sub={`${timeTextDisplay(one.time, { part: 'second' })} · ${whoGet(one.actor)}`}
						/>
					</div>
				))}
			</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Close</button>
			</div>
		</div>
	);
});

// where a doc page was filed, the latest change first: its state, when (with its zone) and who.
// who is the account; the running page that asked, when the request named one, is said on hover
const StateHistory = observer(function StateHistory({ store, dialog }) {
	const root = store.rootGet(dialog.vaultId, dialog.id);
	if (!root) return <div className="doc-note" data-error>The doc page is gone meanwhile.</div>;
	const account = store.overview?.account;
	const whoGet = (actor) => (actor?.userId && actor.userId === account?.userId ? account.userName || actor.userId : actor?.userId || 'unknown');
	const historyList = [...(root.stateHistory ?? [])].reverse();
	return (
		<div className="doc-auth-form">
			<div className="doc-console-wrap">Where <b>{root.name}</b> was filed, the latest change first.</div>
			<div className="doc-console-list">
				{historyList.length === 0 ? <div className="doc-console-list-empty">Nothing was kept of it.</div> : null}
				{historyList.map((one, index) => (
					<div key={`${one.time}-${index}`} className="doc-console-list-row" title={one.actor?.clientInstanceId ? `asked by the running page ${one.actor.clientInstanceId}` : undefined}>
						<span className="doc-console-list-index">{historyList.length - index}</span>
						<CellTwoLine
							main={<span className="remote-vault-filed"><DocPageStateBadge state={one.state} />{index === 0 ? <span className="doc-console-cell-sub">what it is now</span> : null}</span>}
							sub={`${timeTextDisplay(one.time, { part: 'second' })} · ${whoGet(one.actor)}`}
						/>
					</div>
				))}
			</div>
			<div className="doc-auth-note">The latest 50 changes are kept.</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Close</button>
			</div>
		</div>
	);
});

const RestoreForm = observer(function RestoreForm({ store, dialog, go }) {
	const snapshot = store.snapshotGet(dialog.vaultId, dialog.snapshotId);
	const root = store.rootGet(dialog.vaultId, dialog.rootId);
	if (!snapshot || !root) return <div className="doc-note" data-error>The snapshot or what it is restored into is gone meanwhile.</div>;
	const word = ROOT_KIND_BY_ID[root.kind].one;
	return (
		<ConfirmForm
			what={<>Make <b>{root.name}</b> hold what the snapshot of <b>{snapshotLabelGet(snapshot)}</b> holds?</>}
			says={`Every file the ${word} holds now (${countText(root.fileCount, 'file', 'files')}) is replaced by the ${countText(snapshot.fileCount, 'file', 'files')} of the snapshot: what it holds now and the snapshot has not is removed. Take a snapshot of it first to keep a way back.`}
			actionLabel="Restore" busyLabel="Starting" onCancel={store.dialogClose}
			onConfirm={async () => {
				const result = await store.snapshotRestore(snapshot, root.rootId);
				if (result.code === 0) {
					store.dialogClose();
					go(rootPlaceBuild(root.vaultId, root.kind, root.rootId));
				}
				return result;
			}}
		/>
	);
});

// the zip of a folder of a desk, and what it does to what the root holds
const ImportForm = observer(function ImportForm({ store, dialog }) {
	const [file, fileSet] = useState(null);
	const [mode, modeSet] = useState(IMPORT_MODE_LIST[0].id);
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	const pickRef = useRef(null);
	const root = store.rootGet(dialog.vaultId, dialog.rootId);
	const sizeMax = store.limitGet('uploadSizeMax', 0);
	const tooLarge = file && sizeMax && file.size > sizeMax ? `The zip is ${sizeText(file.size)}, more than one upload may be (${sizeText(sizeMax)}).` : '';
	const reason = !file ? 'Choose a zip first' : tooLarge;
	const send = async () => {
		stateSet({ isBusy: true, message: '' });
		const result = await store.zipImport(dialog.vaultId, dialog.rootId, file, mode);
		if (result.code !== 0) stateSet({ isBusy: false, message: result.message });
		else store.dialogClose();
	};
	return (
		<div className="doc-auth-form">
			<div className="doc-auth-field">
				<span className="doc-auth-field-label">Zip</span>
				<span className="remote-vault-pick">
					<button type="button" className="doc-button" onClick={() => pickRef.current?.click()}>Choose a zip…</button>
					<span className="remote-vault-pick-name" data-empty={file ? undefined : ''} title={file?.name}>{file ? `${file.name} · ${sizeText(file.size)}` : 'none chosen yet'}</span>
					<input ref={pickRef} type="file" accept=".zip,application/zip" hidden onChange={(event) => { fileSet(event.target.files[0] ?? null); stateSet({ isBusy: false, message: '' }); }} />
				</span>
			</div>
			<div className="doc-auth-field">
				<span className="doc-auth-field-label">Into {root?.name}</span>
				<SegmentedControl
					data={{ valueSelected: mode, segList: IMPORT_MODE_LIST.map((one) => ({ value: one.id, label: one.label })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') modeSet(eventData.valueSelected); }}
				/>
			</div>
			<div className="doc-auth-note remote-vault-import-says">{IMPORT_MODE_LIST.find((one) => one.id === mode).says}</div>
			<div className="doc-auth-note">The zip holds a folder as a desk has it: every file at its path. When all its files lie in one top folder, that folder is left out; what a desk adds beside the files (__MACOSX, .DS_Store) too.</div>
			<div className="doc-auth-message" data-error={state.message || tooLarge ? '' : undefined}>{state.message || tooLarge}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="button" className="doc-button" data-primary disabled={Boolean(reason) || state.isBusy} title={reason} onClick={() => void send()}>{state.isBusy ? 'Sending' : 'Import'}</button>
			</div>
		</div>
	);
});

// a path a person typed, refused before the service is asked when it is none
function pathSubmit(path, run) {
	const problem = pathProblemGet(path);
	return problem ? Promise.resolve({ code: -1, message: problem }) : run();
}

function FileNewForm({ store, dialog }) {
	return (
		<FieldForm
			label="Name" placeholder="notes.md" actionLabel="Make" onCancel={store.dialogClose}
			note={`It is made empty in /${dialog.dir}, and opened. A name with "/" makes it in a folder below (part/notes.md); a folder is there once a file lies in it.`}
			onSubmit={(typed) => {
				const path = pathJoin(dialog.dir, typed);
				return pathSubmit(path, async () => {
					const result = await store.fileChange(dialog.vaultId, dialog.rootId, [{ op: 'write', path, text: '', hashBase: '' }]);
					if (result.code === 0) store.dialogOpen({ kind: 'file', vaultId: dialog.vaultId, rootId: dialog.rootId, path });
					return result;
				});
			}}
		/>
	);
}

function FileMoveForm({ store, dialog }) {
	return (
		<FieldForm
			label="Path" valueStart={dialog.path} actionLabel="Move" onCancel={store.dialogClose}
			note={dialog.isDir ? `Its path from the top of the root. The folder is moved with every file below it.${dialog.partSays ?? ''}` : 'Its path from the top of the root: another name renames it, another folder moves it.'}
			onSubmit={(typed) => {
				const path = pathJoin('', typed);
				if (path === dialog.path) {
					store.dialogClose();
					return Promise.resolve({ code: 0 });
				}
				return pathSubmit(path, async () => {
					const result = await store.pathChange(dialog.vaultId, dialog.rootId, { op: 'move', from: dialog.path, to: path }, dialog.fileCount);
					if (result.code === 0) store.dialogClose();
					return result;
				});
			}}
		/>
	);
}

// one file: what it is, and what it holds. text is read and changed here, and saved with the hash
// it was read with as its condition: when another page or a script wrote it meanwhile, nothing is
// overwritten, and the dialog says so. bytes that are no text are shown when they are a picture,
// and downloaded otherwise.
const FileView = observer(function FileView({ store, dialog }) {
	const { vaultId, rootId, path } = dialog;
	const [read, readSet] = useState({ state: 'loading', file: null, message: '' });
	const [draft, draftSet] = useState('');
	const [save, saveSet] = useState({ isBusy: false, message: '', isError: false, isConflict: false });
	const load = async () => {
		readSet((before) => ({ ...before, state: 'loading' }));
		const result = await store.api.fileGet({ vaultId, rootId, path });
		if (result.code !== 0) {
			readSet({ state: 'error', file: null, message: result.message });
			return;
		}
		readSet({ state: 'ready', file: result.data.file, message: '' });
		draftSet(result.data.file.text ?? '');
		saveSet({ isBusy: false, message: '', isError: false, isConflict: false });
	};
	useEffect(() => { void load(); }, [vaultId, rootId, path]);  // eslint-disable-line react-hooks/exhaustive-deps
	const { file } = read;
	if (read.state === 'error') return <div className="doc-note" data-error>{read.message}</div>;
	if (!file) return <div className="doc-status">Reading the file</div>;
	const root = store.rootGet(vaultId, rootId);
	// why it is not saved: its root is busy, or a doc page filed in the archive or in the trash
	const busy = store.rootFileLockReasonGet(root);
	const isText = typeof file.text === 'string';
	const isChanged = isText && draft !== file.text;
	const saveReason = busy || (!isChanged ? 'Nothing was changed' : '');
	const write = async () => {
		saveSet({ isBusy: true, message: '', isError: false, isConflict: false });
		const result = await store.fileChange(vaultId, rootId, [{ op: 'write', path, text: draft, hashBase: file.hash }]);
		if (result.code === 0) {
			const written = result.data.fileList[0];
			readSet({ state: 'ready', file: { ...file, ...(written ?? {}), text: draft }, message: '' });
			saveSet({ isBusy: false, message: `Saved: the root is at revision ${result.data.revision}.`, isError: false, isConflict: false });
		} else {
			const isConflict = result.data?.reason === 'changed';
			saveSet({
				isBusy: false, isError: true, isConflict,
				message: isConflict ? 'It was changed meanwhile by another page or a script, so nothing was written. Read it again to see what it holds now: what was typed here is then gone.' : result.message,
			});
		}
	};
	return (
		<div className="doc-console-detail">
			<FactGrid>
				<Fact label="Path" title={file.path}>{file.path}</Fact>
				<Fact label="Size">{sizeText(file.size)}</Fact>
				<Fact label="Type">{contentTypeText(file.contentType)}</Fact>
				<Fact label="Hash" title={`sha-256: ${file.hash}`}>{hashShort(file.hash)}</Fact>
				<Fact label="Changed" title={`at revision ${file.revision} of the root`}>{timeTextDisplay(file.timeUpdated)}</Fact>
			</FactGrid>
			{isText ? (
				<textarea
					className="doc-console-code remote-vault-file-text" spellCheck={false} value={draft} readOnly={Boolean(busy)} aria-label={`The text of ${file.path}`}
					onChange={(event) => { draftSet(event.target.value); if (save.message && !save.isConflict) saveSet({ isBusy: false, message: '', isError: false, isConflict: false }); }}
				/>
			) : (
				<div className="remote-vault-file-bytes">
					{file.dataBase64 && isImageType(file.contentType)
						? <img src={`data:${contentTypeText(file.contentType)};base64,${file.dataBase64}`} alt={file.path} />
						: <span className="doc-note">{file.url ? 'It is larger than travels inline: download it to open it.' : 'Its bytes are no text: download it to open it.'}</span>}
				</div>
			)}
			<div className="remote-vault-file-foot">
				<span className="doc-auth-message" data-error={save.isError ? '' : undefined}>{save.message}</span>
				<button type="button" className="doc-button" title="Save it on this machine" onClick={() => void store.fileDownload(vaultId, rootId, path)}>
					<Download size={12} aria-hidden="true" /><span>Download</span>
				</button>
				{isText ? (
					<>
						<button type="button" className="doc-button" disabled={!isChanged && !save.isConflict} title={isChanged || save.isConflict ? 'Read it from the service again: what was typed here is dropped' : 'Nothing was changed'} onClick={() => void load()}>
							{save.isConflict ? 'Read again' : 'Revert'}
						</button>
						<button type="button" className="doc-button" data-primary disabled={Boolean(saveReason) || save.isBusy} title={saveReason || 'Write it, on the condition that it still holds what was read'} onClick={() => void write()}>
							{save.isBusy ? 'Saving' : 'Save'}
						</button>
					</>
				) : null}
			</div>
		</div>
	);
});
