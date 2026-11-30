import { useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
	Archive, ArchiveRestore, ArrowDown, ArrowUp, Camera, Download, File, FileArchive, FileImage, FilePlus, FileText, Folder, KeyRound, Snowflake, Trash2, Undo2,
	Upload, X,
} from 'lucide-react';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { pathNavBuild } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/PathNav.js';
import { PathNavBar } from '@react-doc-package/cloud-dev-vis/comp-mdx/card-diagram-switch/PathNavBar.jsx';
import { timeTextDisplay } from '@wwf971/react-doc';
import { menuPointOf } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { AddButton, LinkButton, PlaceHead, SectionHead, timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellIcon, CellNumber, CellText, CellTwoLine, Fact, FactGrid, RemoteTable } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import {
	PART_LIST, ROOT_KIND_BY_ID, aliasBuild, aliasNext, aliasProblemGet, contentTypeText, countText, docPageVersionText, hashShort, isImageType, rootPlaceBuild,
	rootStateBeforeGet, rootStateGet, sizeText, templatePlaceBuild, vaultPlaceBuild, versionFreezeReasonGet, versionOriginText, versionOriginTitle,
} from './vault-format.js';
import { DocPageStateBadge, MountedBy, RootState, RowMenuButton, SnapshotTable } from './VaultPlaceTop.jsx';

// The places of the console that are a folder of files: a doc page and a workspace (a root: its
// facts, for a workspace its mounts, then its files a folder at a time, or its model, or its
// snapshots), and a snapshot (its files as they were). The folder is the place: the path bar walks
// it. Each place draws the state of the console (VaultStore) and asks it for what a click does.
// A doc page says where it is filed (active, archived, in the trash) and which workspaces mount
// it; archived or in the trash, its files are shown and not changed. A doc page also says the
// version it holds, and lists its versions (a click shows the files of one): a version is frozen
// there, and a push key made for a desk.

const ROOT_VIEW_LIST = [{ value: 'file', label: 'Files' }, { value: 'model', label: 'Model' }, { value: 'version', label: 'Versions', isDocPage: true }, { value: 'snapshot', label: 'Snapshots' }];

function fileIconGet(item) {
	if (item.kind === 'dir') return Folder;
	const type = contentTypeText(item.contentType);
	if (isImageType(type)) return FileImage;
	if (type === 'application/zip') return FileArchive;
	return type.startsWith('text/') || type === 'application/json' ? FileText : File;
}

// the template a root was made of: its name and version, a click opening the template while the
// account still finds it
const MadeOf = observer(function MadeOf({ store, go, root }) {
	const template = store.templateOfRootGet(root);
	const text = `${root.from.templateName || 'a template'}, version ${root.from.version}`;
	if (!template) return <span title="The template is gone, or no longer offered to this account">{text}</span>;
	return <LinkButton title="Open the template" onClick={() => go(templatePlaceBuild(template.templateId))}>{text}</LinkButton>;
});

// ------------------------------------------------------------------------------ a root

export const PlaceRootFolder = observer(function PlaceRootFolder({ store, go, vaultId, rootId, pathList }) {
	const root = store.rootGet(vaultId, rootId);
	const uploadRef = useRef(null);
	if (!root) return null;
	const word = ROOT_KIND_BY_ID[root.kind];
	const busy = store.rootBusyReasonGet(root);
	// why its files are not changed now: it is busy, or filed in the archive or in the trash
	const lock = store.rootFileLockReasonGet(root);
	const state = rootStateGet(root);
	const snapshotList = store.snapshotListOfRoot(vaultId, rootId);
	const isDocPage = root.kind === 'docPage';
	const viewList = ROOT_VIEW_LIST.filter((one) => isDocPage || !one.isDocPage);
	const view = pathList.length > 0 ? 'file' : viewList.some((one) => one.value === store.rootView) ? store.rootView : 'file';
	const versionRead = isDocPage ? store.versionListGet(vaultId, rootId) : null;
	const countByView = { snapshot: snapshotList.length, version: versionRead?.versionList?.length };
	// why no version is frozen now: something is at work on it, or it holds its latest version as it is
	const freezeReason = isDocPage ? busy || versionFreezeReasonGet(root) : '';
	const keyReason = store.keyReasonGet();
	const dir = pathList.join('/');
	const placeOf = (rest) => rootPlaceBuild(vaultId, root.kind, rootId, rest);
	return (
		<div className="doc-console-place">
			<PlaceHead title={root.name} says={root.note}>
				<RootState store={store} root={root} />
				<button type="button" className="doc-button" disabled={Boolean(busy)} title={busy || `Keep the files of this ${word.one} as they are now, as one zip`} onClick={() => void store.snapshotCreate(root)}>
					<Camera size={12} aria-hidden="true" /><span>Snapshot</span>
				</button>
				<button type="button" className="doc-button" disabled={Boolean(lock)} title={lock || 'Write the files of a zip of a folder into it'} onClick={() => store.dialogOpen({ kind: 'import', vaultId, rootId })}>
					<FileArchive size={12} aria-hidden="true" /><span>Import a zip</span>
				</button>
				<RowMenuButton title={`More of this ${word.one}`} onOpen={(point) => store.menuOpen({ kind: 'root', vaultId, id: rootId, point })} />
			</PlaceHead>
			<FactGrid>
				<Fact label="Files">{root.fileCount}</Fact>
				<Fact label="Size">{sizeText(root.size)}</Fact>
				<Fact label="Revision" title="raised by every change of its files">{root.revision}</Fact>
				{root.kind === 'docPage'
					? <Fact label="Mounted by"><MountedBy store={store} go={go} root={root} /></Fact>
					: <Fact label="Mounts">{countText(root.mountList.length, 'doc page', 'doc pages')}</Fact>}
				{isDocPage ? (
					<Fact label="Version" title="the files of a doc page frozen, numbered 1, 2, 3: a deployment builds one">
						<LinkButton title="Its versions" onClick={() => { store.rootViewSet('version'); if (pathList.length > 0) go(placeOf([])); }}>{docPageVersionText(root.version)}</LinkButton>
					</Fact>
				) : null}
				{isDocPage ? <Fact label="Push keys" title="the keys of the account that push versions of it: those naming it, and those of its whole vault"><PushKeyCount store={store} go={go} root={root} /></Fact> : null}
				{root.kind === 'docPage' ? (
					<Fact label="Filed">
						<span className="remote-vault-filed">
							<DocPageStateBadge state={state} />
							<LinkButton title="Every change of where it was filed: when, and by whom" onClick={() => store.dialogOpen({ kind: 'stateHistory', vaultId, id: rootId })}>History</LinkButton>
						</span>
					</Fact>
				) : null}
				<Fact label="Changed">{timeTextDisplay(root.timeUpdated)}</Fact>
				<Fact label="Made">{timeTextDisplay(root.timeCreated)}</Fact>
				{root.from ? <Fact label="Made of" title="The template it was made of. Nothing ties it to that template: it stays as it is whatever becomes of it"><MadeOf store={store} go={go} root={root} /></Fact> : null}
				{(root.from?.storageList ?? []).length ? (
					<Fact label="Its spaces" title="The space each of its remote storage points was given when it was made: what it keeps there is its own">
						{root.from.storageList.map((one) => `${one.pointId}: ${one.space}`).join(', ')}
					</Fact>
				) : null}
			</FactGrid>
			{state !== 'active' ? <FiledNotice store={store} root={root} busy={busy} /> : null}
			{root.kind === 'workspace' && pathList.length === 0 ? <MountList store={store} go={go} workspace={root} isBusy={Boolean(busy)} /> : null}
			<SectionHead>
				<SegmentedControl
					data={{ valueSelected: view, segList: viewList.map((one) => ({ value: one.value, label: countByView[one.value] === undefined ? one.label : `${one.label} ${countByView[one.value]}` })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => {
						if (eventType !== 'valueSelectedChange') return;
						store.rootViewSet(eventData.valueSelected);
						if (pathList.length > 0) go(placeOf([]));
					}}
				/>
				{view === 'file' ? <span className="doc-console-section-says" title="the folder shown, from the top of the root">/{dir}</span> : null}
				{view === 'file' ? (
					<span className="remote-vault-section-act">
						<AddButton
							label="New file" Icon={FilePlus} isDisabled={Boolean(lock)} title={lock || 'A new file in this folder: its name is asked, then it is opened'}
							onClick={() => store.dialogOpen({ kind: 'fileNew', vaultId, rootId, dir })}
						/>
						<AddButton
							label="Upload" Icon={Upload} isDisabled={Boolean(lock)} title={lock || 'Put files of this machine into this folder'}
							onClick={() => uploadRef.current?.click()}
						/>
						<input
							ref={uploadRef} type="file" multiple hidden
							onChange={(event) => {
								const fileList = [...event.target.files];
								event.target.value = '';
								if (fileList.length) void store.fileListUpload(vaultId, rootId, dir, fileList);
							}}
						/>
					</span>
				) : null}
				{view === 'version' ? (
					<span className="remote-vault-section-act">
						<AddButton
							label="Freeze a version" Icon={Snowflake} isDisabled={Boolean(freezeReason)}
							title={freezeReason || `Keep what ${root.name} holds now as version ${(root.version?.last ?? 0) + 1}: never changed after`}
							onClick={() => void store.versionCreate(root)}
						/>
						<AddButton
							label="New push key" Icon={KeyRound} isDisabled={Boolean(keyReason)}
							title={keyReason || 'A key for a desk: the command line of react-doc pushes versions of this doc page with it'}
							onClick={() => store.pushKeyNew(root)}
						/>
					</span>
				) : null}
			</SectionHead>
			{view === 'file' ? <FileTable store={store} go={go} root={root} pathList={pathList} /> : null}
			{view === 'version' ? <VersionView store={store} root={root} read={versionRead} /> : null}
			{view === 'model' ? <ModelView store={store} go={go} root={root} /> : null}
			{view === 'snapshot' ? (
				<SnapshotTable store={store} go={go} tableId="rootSnapshot" rowList={snapshotList} emptyText={`No snapshot of this ${word.one} yet. Snapshot keeps its files as they are now.`} />
			) : null}
		</div>
	);
});

// what is said of a doc page filed in the archive or in the trash, with the one button that undoes
// it: Restore puts a doc page of the trash back where it was filed before
function FiledNotice({ store, root, busy }) {
	const isTrashed = rootStateGet(root) === 'trashed';
	const stateBack = isTrashed ? rootStateBeforeGet(root) : 'active';
	const Icon = isTrashed ? Undo2 : ArchiveRestore;
	const backSays = stateBack === 'archived' ? 'Back into the archive, where it was filed before' : 'Among the doc pages in use again: its files are changed again';
	return (
		<SectionHead
			title={isTrashed ? 'In the trash' : 'Archived'} Icon={isTrashed ? Trash2 : Archive}
			says={isTrashed ? 'Its files are not changed and no workspace mounts it, until it is restored or deleted for good.' : 'It is kept as it is: its files are read and not changed, until it is unarchived.'}
		>
			<span className="remote-vault-section-act">
				<button type="button" className="doc-button" disabled={Boolean(busy)} title={busy || backSays} onClick={() => void store.docPageStateSet(root, stateBack)}>
					<Icon size={12} aria-hidden="true" /><span>{isTrashed ? 'Restore' : 'Unarchive'}</span>
				</button>
			</span>
		</SectionHead>
	);
}

// the files of a folder of a root: a click enters a folder or opens a file
const FileTable = observer(function FileTable({ store, go, root, pathList }) {
	const { vaultId, rootId } = root;
	const dir = pathList.join('/');
	const read = store.fileListGet(vaultId, rootId, dir);
	const pathOf = (item) => (dir ? `${dir}/${item.name}` : item.name);
	const columnList = [
		{ id: 'name', label: 'Name', width: 380, render: (item) => <CellIcon Icon={fileIconGet(item)} kind={item.kind}><CellText text={item.name} /></CellIcon> },
		{ id: 'kind', label: 'Kind', width: 150, render: (item) => <CellText text={item.kind === 'dir' ? 'folder' : contentTypeText(item.contentType)} isMuted /> },
		{ id: 'count', label: 'Files below', width: 110, align: 'right', render: (item) => <CellNumber text={item.kind === 'dir' ? String(item.fileCount) : ''} /> },
		{ id: 'size', label: 'Size', width: 100, align: 'right', render: (item) => <CellNumber text={sizeText(item.size)} /> },
		{ id: 'time', label: 'Changed', width: 130, render: (item) => <CellNumber text={item.kind === 'dir' ? '' : timeShort(item.timeUpdated)} title={item.kind === 'dir' ? '' : `at revision ${item.revision}`} /> },
	];
	// a folder with no file below it is no folder: said, with the way up
	if (read.state === 'error') {
		return (
			<div className="doc-note" data-error={read.code === -3 ? undefined : ''}>
				{read.code === -3 ? 'No file lies below this folder any more, so it is no folder. ' : `${read.message} `}
				{pathList.length ? <LinkButton onClick={() => go(rootPlaceBuild(vaultId, root.kind, rootId, pathList.slice(0, -1)))}>Go up</LinkButton> : null}
			</div>
		);
	}
	return (
		<RemoteTable
			store={store} tableId="rootFile" columnList={columnList} rowList={read.itemList ?? []} rowIdGet={(item) => item.name}
			emptyText={read.state === 'loading' && !read.itemList ? 'Reading the folder' : 'No file yet. Make one, upload some, or import a zip.'}
			onRowClick={(item) => {
				if (item.kind === 'dir') go(rootPlaceBuild(vaultId, root.kind, rootId, [...pathList, item.name]));
				else store.dialogOpen({ kind: 'file', vaultId, rootId, path: pathOf(item) });
			}}
			onRowMenu={(item, point) => store.menuOpen({ kind: 'file', vaultId, rootId, path: pathOf(item), isDir: item.kind === 'dir', fileCount: item.kind === 'dir' ? item.fileCount : 1, point })}
		/>
	);
});

// ----------------------------------------------------------------------------- versions

// how many keys push versions of a doc page; a click goes to the keys
const PushKeyCount = observer(function PushKeyCount({ store, go, root }) {
	const read = store.keyListGet();
	if (!read.keyList) return read.state === 'error' ? <span title={read.message}>not read</span> : <span>…</span>;
	const keyList = store.keyListOfDocPage(root.vaultId, root.rootId);
	return (
		<LinkButton title={keyList.length ? keyList.map((key) => key.name).join(', ') : 'No key pushes it yet: New push key, at its versions, makes one'} onClick={() => go('/key')}>
			{keyList.length ? countText(keyList.length, 'key', 'keys') : 'none'}
		</LinkButton>
	);
});

// the versions of a doc page, the newest first: a click shows the files of one, its ⋯ downloads,
// notes or removes it
const VersionView = observer(function VersionView({ store, root, read }) {
	const { vaultId, rootId } = root;
	const place = store.versionPlaceOf(vaultId, rootId);
	if (place.version) return <VersionFileView store={store} root={root} place={place} version={(read.versionList ?? []).find((one) => one.version === place.version)} />;
	if (read.state === 'error' && !read.versionList) return <div className="doc-note" data-error>{read.message}</div>;
	const held = root.version ?? {};
	const subOf = (version) => [version.isLatest ? 'the latest' : '', held.at === version.version && !held.isChanged ? 'held now' : ''].filter(Boolean).join(' · ');
	const columnList = [
		{ id: 'version', label: 'Version', width: 150, render: (version) => <CellTwoLine main={`Version ${version.version}`} sub={subOf(version)} /> },
		{ id: 'note', label: 'Note', width: 280, render: (version) => <CellText text={version.note || 'no note'} isMuted={!version.note} /> },
		{ id: 'origin', label: 'Came from', width: 200, render: (version) => <CellText text={versionOriginText(version)} title={versionOriginTitle(version)} /> },
		{ id: 'time', label: 'Made', width: 140, render: (version) => <CellNumber text={timeShort(version.timeCreated)} title={`frozen at revision ${version.revision} of the doc page${version.actor?.keyId ? ', pushed with a key' : ''}`} /> },
		{ id: 'file', label: 'Files', width: 70, align: 'right', render: (version) => <CellNumber text={String(version.fileCount)} /> },
		{ id: 'size', label: 'Size', width: 100, align: 'right', render: (version) => <CellNumber text={sizeText(version.size)} title={`its zip: ${sizeText(version.zipSize)}`} /> },
	];
	return (
		<RemoteTable
			store={store} tableId="rootVersion" columnList={columnList} rowList={read.versionList ?? []} rowIdGet={(version) => String(version.version)}
			emptyText={read.state === 'loading' && !read.versionList ? 'Reading its versions' : 'No version yet. Freeze a version keeps what it holds now as version 1; a desk pushes one with a push key.'}
			onRowClick={(version) => store.versionOpenSet({ vaultId, docPageId: rootId, version: version.version, pathList: [] })}
			onRowMenu={(version, point) => store.menuOpen({ kind: 'version', vaultId, id: rootId, version: version.version, point })}
		/>
	);
});

// the files of one version, a folder at a time: the path bar walks them (the bar of every place of
// the console), its first segment goes back to every version
const VersionFileView = observer(function VersionFileView({ store, root, place, version }) {
	const { vaultId, rootId } = root;
	const dir = place.pathList.join('/');
	const read = store.versionFileListGet(vaultId, rootId, place.version, dir);
	const nav = pathNavBuild(store.versionNav, store.versionNavProviderBuild(vaultId, rootId));
	const columnList = [
		{ id: 'name', label: 'Name', width: 380, render: (item) => <CellIcon Icon={fileIconGet(item)} kind={item.kind}><CellText text={item.name} /></CellIcon> },
		{ id: 'kind', label: 'Kind', width: 110, render: (item) => <CellText text={item.kind === 'dir' ? 'folder' : 'file'} isMuted /> },
		{ id: 'count', label: 'Files below', width: 110, align: 'right', render: (item) => <CellNumber text={item.kind === 'dir' ? String(item.fileCount) : ''} /> },
		{ id: 'size', label: 'Size', width: 100, align: 'right', render: (item) => <CellNumber text={sizeText(item.size)} /> },
		{ id: 'hash', label: 'Hash', width: 160, render: (item) => <CellText text={item.kind === 'dir' ? '' : hashShort(item.hash)} isMuted title={item.hash ? `sha-256: ${item.hash}` : undefined} /> },
	];
	const trailing = version ? (
		<span className="remote-vault-version-trailing">
			{version.note ? <span className="doc-console-section-says" title={version.note}>{version.note}</span> : null}
			<button type="button" className="doc-button" title="Download its zip: the files of this version, as they were frozen" onClick={() => void store.versionDownload(version)}>
				<Download size={12} aria-hidden="true" /><span>Download</span>
			</button>
		</span>
	) : null;
	return (
		<>
			<PathNavBar nav={nav} label="Place in the versions" className="doc-console-path remote-vault-version-bar" noun={{ one: 'folder', many: 'folders' }} trailing={trailing} />
			{read.state === 'error' ? <div className="doc-note" data-error>{read.message}</div> : (
				<RemoteTable
					store={store} tableId="versionFile" columnList={columnList} rowList={read.itemList ?? []} rowIdGet={(item) => item.name}
					emptyText={read.state === 'loading' ? 'Reading the folder' : 'The version holds no file here.'}
					onRowClick={(item) => { if (item.kind === 'dir') store.versionOpenSet({ vaultId, docPageId: rootId, version: place.version, pathList: [...place.pathList, item.name] }); }}
				/>
			)}
		</>
	);
});

// ------------------------------------------------------------------------------ mounts

// the doc pages a workspace mounts, in their order: each moved and taken out in place, its alias
// typed where it stands; one more is added from the doc pages in use of the vault (one that was
// archived while mounted stays in its row, and says so)
const MountList = observer(function MountList({ store, go, workspace, isBusy }) {
	const addRef = useRef(null);
	const { vaultId } = workspace;
	const mountList = workspace.mountList;
	const docPageList = store.docPageListFiled(vaultId, 'active');
	const unmountedCount = docPageList.filter((page) => !mountList.some((mount) => mount.docPageId === page.rootId)).length;
	const mountMax = store.limitGet('mountCountMax', 50);
	const addReason = isBusy ? 'An action is at work on this workspace'
		: docPageList.length === 0 ? 'The vault has no doc page in use to mount'
			: unmountedCount === 0 ? 'Every doc page in use of the vault is mounted already'
				: mountList.length >= mountMax ? `A workspace mounts at most ${mountMax} doc pages` : '';
	const set = (list) => void store.mountSet(workspace, list);
	const move = (index, step) => {
		const list = [...mountList];
		[list[index], list[index + step]] = [list[index + step], list[index]];
		set(list);
	};
	return (
		<>
			<SectionHead title="Mounts" says="the doc pages this workspace serves, in their order; the first is its main doc page">
				<span ref={addRef}>
					<AddButton
						label="Mount a doc page" isDisabled={Boolean(addReason)} title={addReason || 'Add a doc page in use of this vault at the end of the mounts'}
						onClick={() => store.menuOpen({ kind: 'mountAdd', vaultId, id: workspace.rootId, point: menuPointOf(addRef.current) })}
					/>
				</span>
			</SectionHead>
			<div className="doc-console-list">
				{mountList.length === 0 ? <div className="doc-console-list-empty">It mounts no doc page yet: it serves nothing.</div> : null}
				{mountList.map((mount, index) => {
					const page = store.rootGet(vaultId, mount.docPageId);
					return (
						<div key={mount.docPageId} className="doc-console-list-row">
							<span className="doc-console-list-index">{index + 1}</span>
							<AliasField
								alias={mount.alias} isDisabled={isBusy}
								problemGet={(alias) => aliasProblemGet(alias, mountList.filter((_one, at) => at !== index).map((one) => one.alias))}
								onSave={(alias) => set(mountList.map((one, at) => (at === index ? { ...one, alias } : one)))}
								onProblem={(problem) => store.noteSet(problem, true)}
							/>
							<button type="button" className="doc-console-list-main" title="Open this doc page" onClick={() => go(vaultPlaceBuild(vaultId, 'doc-page', mount.docPageId))}>
								<span className="doc-console-cell-main">
									{mount.docPageName || mount.docPageId}
									{rootStateGet(page) === 'archived' ? <span className="doc-badge-outline remote-vault-mount-mark" title="This doc page is archived: it is still served, and its files are not changed">archived</span> : null}
								</span>
								<span className="doc-console-cell-sub">{mount.isMain ? 'the main doc page · ' : ''}{page ? countText(page.fileCount, 'file', 'files') : ''}</span>
							</button>
							<span className="doc-console-list-act">
								<button type="button" className="doc-console-row-menu" title={index === 0 ? 'It is the first already' : 'Earlier; first, it is the main doc page'} aria-label="Move earlier" disabled={isBusy || index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} aria-hidden="true" /></button>
								<button type="button" className="doc-console-row-menu" title={index === mountList.length - 1 ? 'It is the last already' : 'Later'} aria-label="Move later" disabled={isBusy || index === mountList.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} aria-hidden="true" /></button>
								<button type="button" className="doc-console-row-menu" title="Take this doc page out of the mounts: it stays in the vault" aria-label="Take out" disabled={isBusy} onClick={() => set(mountList.filter((_one, at) => at !== index))}><X size={14} aria-hidden="true" /></button>
							</span>
						</div>
					);
				})}
			</div>
		</>
	);
});

// the alias of a mount, typed where it stands: a click opens it in the box it is drawn in (nothing
// moves), Enter or leaving it saves, Escape leaves it as it was. an alias that is none is not
// saved: the field stays open and says why
function AliasField({ alias, isDisabled, problemGet, onSave, onProblem }) {
	const [draft, draftSet] = useState(null);
	if (draft === null) {
		return (
			<button type="button" className="remote-vault-alias" disabled={isDisabled} title="The word this doc page is named by in the workspace: click to change it" onClick={() => draftSet(alias)}>
				{alias}
			</button>
		);
	}
	const problem = draft === alias ? '' : problemGet(draft);
	const save = () => {
		if (draft === alias) return draftSet(null);
		if (problem) return onProblem(problem);
		onSave(draft);
		return draftSet(null);
	};
	return (
		<input
			className="remote-vault-alias is-open" autoFocus spellCheck={false} value={draft} data-error={problem ? '' : undefined} title={problem}
			onFocus={(event) => event.target.select()}
			onChange={(event) => draftSet(event.target.value.trim())}
			onBlur={() => (problem ? draftSet(null) : save())}
			onKeyDown={(event) => {
				if (event.key === 'Enter') save();
				if (event.key === 'Escape') draftSet(null);
			}}
		/>
	);
}

// the alias a doc page gets when it is mounted: made of its name, free among the mounts
export function mountAliasNext(page, mountList) {
	return aliasNext(aliasBuild(page.name), mountList.map((mount) => mount.alias));
}

// ------------------------------------------------------------------------------- model

// what a root holds as react-doc understands it: its entry, its parts counted, what of it does
// not work in a vault, and for a doc page its frontend objects (a click opens the folder of one)
const ModelView = observer(function ModelView({ store, go, root }) {
	const read = store.modelGet(root.vaultId, root.rootId);
	if (read.state === 'error') return <div className="doc-note" data-error>{read.message}</div>;
	const model = read.model;
	if (!model) return <div className="doc-status">Reading what it holds</div>;
	const count = model.countByPart ?? {};
	const head = model.kind === 'workspace' ? model.workspaceFile : model.entry;
	const packageText = (head?.packageList ?? []).map((one) => one.name ?? one.dir).join(', ');
	const columnList = [
		{ id: 'name', label: 'Frontend object', width: 260, render: (one) => <CellTwoLine main={one.name || one.dirName} sub={one.objectId} /> },
		{ id: 'type', label: 'Type', width: 200, render: (one) => <CellText text={one.type} isMuted={!one.type} /> },
		{ id: 'item', label: 'Items', width: 80, align: 'right', render: (one) => <CellNumber text={String(one.itemCount)} /> },
		{ id: 'partition', label: 'Partitions', width: 180, render: (one) => <CellText text={one.partitionList.map((partition) => (partition.isBound ? `${partition.name} (bound)` : partition.name)).join(', ')} isMuted title="a partition bound to a storage point keeps its items there" /> },
		{ id: 'path', label: 'Folder', width: 320, render: (one) => <CellText text={one.path} isMuted /> },
	];
	return (
		<>
			<FactGrid>
				{model.kind === 'workspace' ? (
					<>
						<Fact label="Workspace file">{head?.path || 'none'}</Fact>
						<Fact label="Title">{head?.title || '—'}</Fact>
					</>
				) : (
					<>
						<Fact label="Entry">{head?.path || 'none'}</Fact>
						<Fact label="Title">{head?.title || '—'}</Fact>
						<Fact label="Home document">{head?.homeDoc || '—'}</Fact>
					</>
				)}
				<Fact label="Packages" title={packageText}>{packageText || 'none'}</Fact>
				{PART_LIST.filter((part) => count[part.id] !== undefined && (count[part.id] > 0 || ['document', 'file', 'meta'].includes(part.id))).map((part) => (
					<Fact key={part.id} label={part.label}>{count[part.id]}</Fact>
				))}
				<Fact label="Read by" title="the version of what reads a model; raised when the folder convention changes">model {model.modelVersion}</Fact>
			</FactGrid>
			{model.problemList.length ? (
				<>
					<SectionHead title={countText(model.problemList.length, 'problem', 'problems')} says="what of it does not work in a vault, each with its path" />
					<div className="doc-console-log remote-vault-problem-list">
						{model.problemList.map((problem, index) => (
							<div key={index} className="doc-console-log-item">
								<span className="doc-console-cell-main">{problem.path}</span>
								<span className="doc-console-cell-sub">{problem.message}</span>
							</div>
						))}
					</div>
				</>
			) : null}
			{model.kind === 'docPage' ? (
				<RemoteTable
					store={store} tableId="modelObject" columnList={columnList} rowList={model.objectFrontendList ?? []} rowIdGet={(one) => one.path}
					emptyText="It has no frontend object."
					onRowClick={(one) => { store.rootViewSet('file'); go(rootPlaceBuild(root.vaultId, root.kind, root.rootId, one.path.split('/'))); }}
				/>
			) : null}
		</>
	);
});

// ---------------------------------------------------------------------------- a snapshot

// one snapshot: what it was taken of, and its files as they were, a folder at a time. It is
// restored into a root, and downloaded as the zip it is.
export const PlaceSnapshot = observer(function PlaceSnapshot({ store, go, vaultId, snapshotId, pathList }) {
	const snapshot = store.snapshotGet(vaultId, snapshotId);
	const restoreRef = useRef(null);
	if (!snapshot) return null;
	const source = snapshot.source ?? {};
	const word = ROOT_KIND_BY_ID[source.kind]?.one ?? 'root';
	const dir = pathList.join('/');
	const read = store.snapshotFileListGet(vaultId, snapshotId, dir);
	const targetCount = store.rootListOf(vaultId, source.kind).length;
	const columnList = [
		{ id: 'name', label: 'Name', width: 380, render: (item) => <CellIcon Icon={fileIconGet(item)} kind={item.kind}><CellText text={item.name} /></CellIcon> },
		{ id: 'kind', label: 'Kind', width: 110, render: (item) => <CellText text={item.kind === 'dir' ? 'folder' : 'file'} isMuted /> },
		{ id: 'count', label: 'Files below', width: 110, align: 'right', render: (item) => <CellNumber text={item.kind === 'dir' ? String(item.fileCount) : ''} /> },
		{ id: 'size', label: 'Size', width: 100, align: 'right', render: (item) => <CellNumber text={sizeText(item.size)} /> },
		{ id: 'hash', label: 'Hash', width: 160, render: (item) => <CellText text={item.kind === 'dir' ? '' : hashShort(item.hash)} isMuted title={item.hash ? `sha-256: ${item.hash}` : undefined} /> },
	];
	return (
		<div className="doc-console-place">
			<PlaceHead title={`Snapshot of ${source.name || `a ${word}`}`} says={snapshot.note}>
				<span ref={restoreRef}>
					<button
						type="button" className="doc-button" disabled={targetCount === 0}
						title={targetCount === 0 ? `The vault has no ${word} to restore it into: make one first` : `Make a ${word} hold what this snapshot holds`}
						onClick={() => store.menuOpen({ kind: 'restoreTarget', vaultId, id: snapshotId, point: menuPointOf(restoreRef.current) })}
					>
						<ArchiveRestore size={12} aria-hidden="true" /><span>Restore</span>
					</button>
				</span>
				<button type="button" className="doc-button" title="Download its zip: a folder a desk opens" onClick={() => void store.snapshotDownload(snapshot)}>
					<Download size={12} aria-hidden="true" /><span>Download</span>
				</button>
				<RowMenuButton title="More of this snapshot" onOpen={(point) => store.menuOpen({ kind: 'snapshot', vaultId, id: snapshotId, point })} />
			</PlaceHead>
			<FactGrid>
				<Fact label="Taken of">
					{snapshot.isSourceThere
						? <LinkButton onClick={() => go(rootPlaceBuild(vaultId, source.kind, source.rootId))}>{source.name}</LinkButton>
						: `${source.name} (removed since)`}
				</Fact>
				<Fact label="Kind">{word}</Fact>
				<Fact label="At revision" title="the revision its root was at when it was taken">{source.revision}</Fact>
				<Fact label="Files">{snapshot.fileCount}</Fact>
				<Fact label="Size" title="its files unzipped, and its zip">{sizeText(snapshot.size)} · zip {sizeText(snapshot.zipSize)}</Fact>
				<Fact label="Taken">{timeTextDisplay(snapshot.timeCreated)}</Fact>
			</FactGrid>
			<SectionHead title="Its files" says={`/${dir}`} />
			{read.state === 'error' ? <div className="doc-note" data-error>{read.message}</div> : (
				<RemoteTable
					store={store} tableId="snapshotFile" columnList={columnList} rowList={read.itemList ?? []} rowIdGet={(item) => item.name}
					emptyText={read.state === 'loading' ? 'Reading the folder' : 'The snapshot holds no file.'}
					onRowClick={(item) => { if (item.kind === 'dir') go(vaultPlaceBuild(vaultId, 'snapshot', snapshotId, [...pathList, item.name])); }}
				/>
			)}
		</div>
	);
});
