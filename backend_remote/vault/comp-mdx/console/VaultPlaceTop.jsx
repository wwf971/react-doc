import { Fragment } from 'react';
import { observer } from 'mobx-react-lite';
import { ChevronDown, Ellipsis, KeyRound, LayoutTemplate, ListChecks } from 'lucide-react';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { timeTextDisplay } from '@wwf971/react-doc';
import { menuPointOf } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { ActionTable, AddButton, LinkButton, PlaceHead, SectionHead, timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { PlaceKeyList } from '../../../console/comp-mdx/kit/RemoteKey.jsx';
import { CellNumber, CellText, CellTwoLine, Fact, FactGrid, RemoteTable, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import {
	DOC_PAGE_STATE_BY_ID, DOC_PAGE_STATE_LIST, ROOT_KIND_BY_ID, SECTION_LIST, countText, docPageVersionText, rootPlaceBuild, rootStateGet, sizeText,
	templatePlaceBuild, vaultPlaceBuild, versionShortText,
} from './vault-format.js';
import { VaultIcon } from './VaultIcon.jsx';
import { VaultMap } from './VaultMap.jsx';
import { TemplateTable } from './VaultPlaceTemplate.jsx';
import { snapshotLabelGet } from './VaultNav.js';

// The places of the console above a root: what the account holds with how it holds together (the
// top), the vaults, and one vault with its doc pages, workspaces and snapshots. Each place draws
// the state of the console (VaultStore) and asks it for what a click does; where the reader is
// belongs to the console (go).

// a new thing is made at once, with the next free name, and opened: its name is changed later
async function vaultNew(store, go) {
	const result = await store.vaultCreate();
	if (result.code === 0) go(vaultPlaceBuild(result.data.vault.vaultId));
}

export async function rootNew(store, go, kind, vaultId) {
	const result = await store.rootCreate(kind, vaultId);
	if (result.code === 0) go(rootPlaceBuild(vaultId, kind, result.data[kind][ROOT_KIND_BY_ID[kind].idKey]));
}

// how many doc pages of a vault are filed where: { active, archived, trashed }
function filedCountGet(vault) {
	const archived = vault.docPageArchivedCount ?? 0;
	const trashed = vault.docPageTrashedCount ?? 0;
	return { active: vault.docPageCount - archived - trashed, archived, trashed };
}

// the doc pages of a vault that are filed away, in words: "1 archived, 2 in the trash" ('' : none)
function filedAwayText(vault) {
	const count = filedCountGet(vault);
	return [count.archived ? `${count.archived} archived` : '', count.trashed ? `${count.trashed} in the trash` : ''].filter(Boolean).join(', ');
}

// what a vault holds, in one line: "3 doc pages (1 archived) · 1 workspace · 2 snapshots · 27 files · 8.1 KB"
function vaultHoldText(vault) {
	const filedAway = filedAwayText(vault);
	const partList = [
		[vault.docPageCount, 'doc page', 'doc pages', filedAway ? ` (${filedAway})` : ''], [vault.workspaceCount, 'workspace', 'workspaces', ''],
		[vault.snapshotCount, 'snapshot', 'snapshots', ''], [vault.fileCount, 'file', 'files', ''],
	].filter(([count]) => count > 0).map(([count, one, many, more]) => `${countText(count, one, many)}${more}`);
	return partList.length ? `${partList.join(' · ')} · ${sizeText(vault.size)}` : 'holds nothing yet';
}

function RowMenuButton({ title, onOpen }) {
	return (
		<button type="button" className="doc-console-row-menu" title={title} aria-label={title} onClick={(event) => onOpen(menuPointOf(event.currentTarget))}>
			<Ellipsis size={15} aria-hidden="true" />
		</button>
	);
}

// ----------------------------------------------------------------------------- the top

// the top of the console: every vault as a frame around what it holds, its workspaces over its doc
// pages with a line for every mount, and what happened last. It says how things hold together
// before any list is read.
export const PlaceTop = observer(function PlaceTop({ store, go }) {
	return (
		<div className="doc-console-place remote-vault-top">
			<PlaceHead
				title="What the account holds"
				says="A vault holds doc pages, workspaces and snapshots: what lies in its frame. A workspace mounts doc pages of its vault: a line down to each, the strong one to its main doc page. A snapshot stands alone and only remembers what it was taken of."
			>
				<AddButton label="New vault" title="A new vault, made at once and opened" onClick={() => void vaultNew(store, go)} />
				<LinkButton onClick={() => go('/vault')}>All vaults</LinkButton>
			</PlaceHead>
			<div className="remote-vault-card-list">
				{store.vaultList.length === 0 ? <div className="remote-vault-card-empty">No vault yet. Make one: it is where doc pages and workspaces are kept.</div> : null}
				{store.vaultList.map((vault) => <VaultCard key={vault.vaultId} store={store} go={go} vault={vault} />)}
			</div>
			<SectionHead title="Templates" Icon={LayoutTemplate} says="a working workspace to make your own of">
				<LinkButton onClick={() => go(templatePlaceBuild())}>All templates</LinkButton>
			</SectionHead>
			<div className="remote-vault-template-box">
				<TemplateTable
					store={store} go={go} tableId="topTemplate" rowList={store.templateList.slice(0, 5)}
					emptyText="No template is offered to this account, and it holds none. A template is made of a workspace or a doc page: Make a template, in its menu."
				/>
			</div>
			<SectionHead title="Latest actions" Icon={ListChecks}>
				<LinkButton onClick={() => go('/action')}>All actions</LinkButton>
			</SectionHead>
			<div className="remote-vault-action-box">
				<ActionTable store={store} tableId="topAction" rowList={store.actionList.slice(0, 6)} emptyText="Nothing was done yet that takes longer than a request." />
			</div>
		</div>
	);
});

const VaultCard = observer(function VaultCard({ store, go, vault }) {
	// a doc page in the trash is not drawn
	const trashedCount = filedCountGet(vault).trashed;
	const isEmpty = vault.docPageCount - trashedCount + vault.workspaceCount === 0;
	return (
		<div className="remote-vault-card">
			<div className="remote-vault-card-head">
				<button type="button" className="remote-vault-card-name" title="Open this vault" onClick={() => go(vaultPlaceBuild(vault.vaultId))}>
					<VaultIcon size={15} /><span>{vault.name}</span>
				</button>
				{vault.isDefault ? <span className="doc-badge-outline" title="The default vault of the account: it is there from the start, and is never removed">default</span> : null}
				<span className="doc-console-section-says">{vaultHoldText(vault)}</span>
				<span className="remote-vault-card-act">
					<AddButton label="Doc page" title="A new doc page in this vault, made at once and opened" onClick={() => void rootNew(store, go, 'docPage', vault.vaultId)} />
					<AddButton label="Workspace" title="A new workspace in this vault, made at once and opened" onClick={() => void rootNew(store, go, 'workspace', vault.vaultId)} />
					<RowMenuButton title="More of this vault" onOpen={(point) => store.menuOpen({ kind: 'vault', id: vault.vaultId, point })} />
				</span>
			</div>
			{isEmpty
				? <div className="remote-vault-card-empty">{trashedCount ? `It holds no workspace, and its ${countText(trashedCount, 'doc page is', 'doc pages are')} in the trash.` : 'It holds no doc page and no workspace yet.'}</div>
				: <VaultMap store={store} vault={vault} go={go} />}
		</div>
	);
});

// --------------------------------------------------------------------------- the vaults

export const PlaceVaultList = observer(function PlaceVaultList({ store, go }) {
	const columnList = [
		{ id: 'name', label: 'Vault', width: 300, render: (vault) => <CellTwoLine main={vault.name} sub={vault.isDefault ? `default vault${vault.note ? ` · ${vault.note}` : ''}` : vault.note} /> },
		{ id: 'docPage', label: 'Doc pages', width: 100, align: 'right', render: (vault) => <CellNumber text={String(vault.docPageCount)} /> },
		{ id: 'workspace', label: 'Workspaces', width: 110, align: 'right', render: (vault) => <CellNumber text={String(vault.workspaceCount)} /> },
		{ id: 'snapshot', label: 'Snapshots', width: 100, align: 'right', render: (vault) => <CellNumber text={String(vault.snapshotCount)} /> },
		{ id: 'file', label: 'Files', width: 90, align: 'right', render: (vault) => <CellNumber text={String(vault.fileCount)} /> },
		{ id: 'size', label: 'Size', width: 100, align: 'right', render: (vault) => <CellNumber text={sizeText(vault.size)} title="its files, and the zips of its snapshots" /> },
		{ id: 'time', label: 'Changed', width: 130, render: (vault) => <CellNumber text={timeShort(vault.timeUpdated)} /> },
	];
	return (
		<div className="doc-console-place">
			<PlaceHead title="Vaults" says="The top resource of an account: a place that holds doc pages, workspaces and snapshots. Nothing of one vault is seen from another.">
				<AddButton label="New vault" title="A new vault, made at once and opened" onClick={() => void vaultNew(store, go)} />
			</PlaceHead>
			<RemoteTable
				store={store} tableId="vault" columnList={columnList} rowList={store.vaultList} rowIdGet={(vault) => vault.vaultId}
				emptyText="No vault yet. Make one to begin."
				onRowClick={(vault) => go(vaultPlaceBuild(vault.vaultId))}
				onRowMenu={(vault, point) => store.menuOpen({ kind: 'vault', id: vault.vaultId, point })}
			/>
		</div>
	);
});

// ---------------------------------------------------------------------------- one vault

function rootStateOf(store, root) {
	if (root.status === 'removing') return { status: 'removing', label: 'removing' };
	const action = store.actionOpenOf('root', root.rootId);
	if (action) return { status: 'running', label: { fileImport: 'importing', snapshotCreate: 'snapshot', snapshotRestore: 'restoring' }[action.kind] ?? 'working' };
	return { status: 'ready', label: 'ready' };
}

export function RootState({ store, root }) {
	const state = rootStateOf(store, root);
	return <StatusBadge status={state.status} label={state.label} title={store.rootBusyReasonGet(root)} />;
}

// where a doc page is filed, in one word: active, archived, in the trash
export function DocPageStateBadge({ state, title }) {
	const one = DOC_PAGE_STATE_BY_ID[state] ?? DOC_PAGE_STATE_BY_ID.active;
	return <StatusBadge status={one.id} label={one.word} tone={one.tone} title={title} />;
}

// the workspaces that mount a doc page, by name, each a click to that workspace: a doc page may be
// mounted by any number of them
export const MountedBy = observer(function MountedBy({ store, go, root }) {
	const workspaceList = store.workspaceListMounting(root.vaultId, root.rootId);
	if (workspaceList.length === 0) return <CellText text="no workspace" isMuted />;
	return (
		<span className="doc-console-cell-text" title={workspaceList.map((workspace) => workspace.name).join(', ')}>
			{workspaceList.map((workspace, index) => (
				<Fragment key={workspace.rootId}>
					{index > 0 ? ', ' : null}
					<LinkButton
						title={`Open the workspace ${workspace.name}`}
						onClick={(event) => { event.stopPropagation(); go(rootPlaceBuild(root.vaultId, 'workspace', workspace.rootId)); }}
					>
						{workspace.name}
					</LinkButton>
				</Fragment>
			))}
		</span>
	);
});

// what is said where a list of doc pages has none, by where they are filed
function docPageEmptyText(store, vaultId, state) {
	if (state === 'archived') return 'The archive is empty. Archive, in the menu of a doc page, keeps it as it is: read, its files not changed.';
	if (state === 'trashed') return 'The trash is empty.';
	return store.rootListOf(vaultId, 'docPage').length ? 'No doc page is in use: those of this vault are in the archive or in the trash.' : 'No doc page in this vault yet.';
}

// the roots of one kind of a vault; state: of its doc pages, those filed there (active, archived, trashed)
export const RootTable = observer(function RootTable({ store, go, vaultId, kind, state = 'active' }) {
	const word = ROOT_KIND_BY_ID[kind];
	const isDocPage = kind === 'docPage';
	const columnList = [
		{ id: 'name', label: word.nameDefault, width: 280, render: (root) => <CellTwoLine main={root.name} sub={root.note} /> },
		{ id: 'state', label: 'State', width: 110, render: (root) => <RootState store={store} root={root} /> },
		...(isDocPage ? [{
			id: 'mount', label: 'Mounted by', width: 180, render: (root) => <MountedBy store={store} go={go} root={root} />,
		}] : [{
			id: 'mount', label: 'Mounts', width: 260,
			render: (root) => (
				<CellText
					text={root.mountList.length ? root.mountList.map((mount) => mount.alias).join(', ') : 'no doc page yet'} isMuted={root.mountList.length === 0}
					title={root.mountList.map((mount) => `${mount.alias}: ${mount.docPageName}${rootStateGet(store.rootGet(vaultId, mount.docPageId)) === 'archived' ? ' (archived)' : ''}`).join('\n')}
				/>
			),
		}]),
		{ id: 'file', label: 'Files', width: 80, align: 'right', render: (root) => <CellNumber text={String(root.fileCount)} /> },
		{ id: 'size', label: 'Size', width: 90, align: 'right', render: (root) => <CellNumber text={sizeText(root.size)} /> },
		{ id: 'revision', label: 'Revision', width: 90, align: 'right', render: (root) => <CellNumber text={String(root.revision)} title="raised by every change of its files" /> },
		...(isDocPage ? [{
			id: 'version', label: 'Version', width: 90, render: (root) => <CellText text={versionShortText(root.version) || 'none yet'} isMuted={!root.version?.last} title={docPageVersionText(root.version)} />,
		}] : []),
		// a doc page filed away says since when: the latest entry of the history of its state
		isDocPage && state !== 'active'
			? { id: 'time', label: state === 'archived' ? 'Archived' : 'Trashed', width: 130, render: (root) => <CellNumber text={timeShort(root.stateHistory?.[root.stateHistory.length - 1]?.time)} /> }
			: { id: 'time', label: 'Changed', width: 130, render: (root) => <CellNumber text={timeShort(root.timeUpdated)} /> },
	];
	return (
		<RemoteTable
			store={store} tableId={`root:${kind}`} columnList={columnList} rowIdGet={(root) => root.rootId}
			rowList={isDocPage ? store.docPageListFiled(vaultId, state) : store.rootListOf(vaultId, kind)}
			emptyText={isDocPage ? docPageEmptyText(store, vaultId, state) : `No ${word.one} in this vault yet.`}
			onRowClick={(root) => go(rootPlaceBuild(vaultId, kind, root.rootId))}
			onRowMenu={(root, point) => store.menuOpen({ kind: 'root', vaultId, id: root.rootId, point })}
		/>
	);
});

// snapshots: of a vault (isSourceShown), or of one root
export const SnapshotTable = observer(function SnapshotTable({ store, go, tableId, rowList, emptyText, isSourceShown = false }) {
	const columnList = [
		{ id: 'time', label: 'Taken', width: 150, render: (snapshot) => <CellNumber text={timeTextDisplay(snapshot.timeCreated)} /> },
		...(isSourceShown ? [{
			id: 'source', label: 'Taken of', width: 240,
			render: (snapshot) => <CellTwoLine main={snapshot.source?.name || '—'} sub={`${ROOT_KIND_BY_ID[snapshot.source?.kind]?.one ?? ''}${snapshot.isSourceThere ? '' : ', removed since'}`} />,
		}] : []),
		{ id: 'note', label: 'Note', width: 240, render: (snapshot) => <CellText text={snapshot.note} isMuted={!snapshot.note} /> },
		{ id: 'revision', label: 'At revision', width: 100, align: 'right', render: (snapshot) => <CellNumber text={String(snapshot.source?.revision ?? '')} title="the revision its root was at" /> },
		{ id: 'file', label: 'Files', width: 80, align: 'right', render: (snapshot) => <CellNumber text={String(snapshot.fileCount)} title={`${sizeText(snapshot.size)} unzipped`} /> },
		{ id: 'size', label: 'Zip', width: 90, align: 'right', render: (snapshot) => <CellNumber text={sizeText(snapshot.zipSize)} /> },
	];
	return (
		<RemoteTable
			store={store} tableId={tableId} columnList={columnList} rowList={rowList} rowIdGet={(snapshot) => snapshot.snapshotId} emptyText={emptyText}
			onRowClick={(snapshot) => go(vaultPlaceBuild(snapshot.vaultId, 'snapshot', snapshot.snapshotId))}
			onRowMenu={(snapshot, point) => store.menuOpen({ kind: 'snapshot', vaultId: snapshot.vaultId, id: snapshot.snapshotId, point })}
		/>
	);
});

// one vault: what it is, and what it holds, a section at a time. The section is part of the place,
// so the doc pages of a vault are a link. Its doc pages are listed by where they are filed: those
// in use first, the archive and the trash one click away.
export const PlaceVault = observer(function PlaceVault({ store, go, vaultId, section }) {
	const vault = store.vaultGet(vaultId);
	if (!vault) return null;
	const countBySection = { 'doc-page': vault.docPageCount, workspace: vault.workspaceCount, snapshot: vault.snapshotCount };
	const filedCount = filedCountGet(vault);
	const filedAway = filedAwayText(vault);
	return (
		<div className="doc-console-place">
			<PlaceHead title={vault.name} says={vault.isDefault ? `The default vault of the account${vault.note ? `. ${vault.note}` : ''}` : vault.note}>
				<AddButton label="New doc page" title="A new doc page in this vault, made at once and opened" onClick={() => void rootNew(store, go, 'docPage', vaultId)} />
				<AddButton label="New workspace" title="A new workspace in this vault, made at once and opened" onClick={() => void rootNew(store, go, 'workspace', vaultId)} />
				<RowMenuButton title="More of this vault" onOpen={(point) => store.menuOpen({ kind: 'vault', id: vaultId, point })} />
			</PlaceHead>
			<FactGrid>
				<Fact label="Doc pages" title={filedAway ? `${filedCount.active} in use, ${filedAway}` : undefined}>{vault.docPageCount}</Fact>
				<Fact label="Workspaces">{vault.workspaceCount}</Fact>
				<Fact label="Snapshots">{vault.snapshotCount}</Fact>
				<Fact label="Files">{vault.fileCount}</Fact>
				<Fact label="Size" title="its files, and the zips of its snapshots">{sizeText(vault.size)}</Fact>
				<Fact label="Made">{timeTextDisplay(vault.timeCreated)}</Fact>
			</FactGrid>
			<SectionHead>
				<SegmentedControl
					data={{ valueSelected: section, segList: SECTION_LIST.map((one) => ({ value: one.id, label: `${one.label} ${countBySection[one.id]}` })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') go(vaultPlaceBuild(vaultId, eventData.valueSelected)); }}
				/>
				{section === 'doc-page' ? (
					<span className="remote-vault-section-act" title="Where the doc pages listed are filed">
						<SegmentedControl
							data={{ valueSelected: store.docPageStateView, segList: DOC_PAGE_STATE_LIST.map((one) => ({ value: one.id, label: `${one.label} ${filedCount[one.id]}` })) }}
							config={{ widthModeSegment: 'auto' }}
							onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') store.docPageStateViewSet(eventData.valueSelected); }}
						/>
					</span>
				) : null}
			</SectionHead>
			{section === 'snapshot'
				? <SnapshotTable store={store} go={go} tableId="vaultSnapshot" rowList={store.snapshotListOf(vaultId)} isSourceShown emptyText="No snapshot in this vault yet. A snapshot is taken on the page of a doc page or a workspace." />
				: <RootTable store={store} go={go} vaultId={vaultId} kind={section === 'workspace' ? 'workspace' : 'docPage'} state={store.docPageStateView} />}
		</div>
	);
});

// ------------------------------------------------------------------------------- keys

// the keys of the account: what lets a program push versions without a session. One is made from
// a doc page, picked here from a menu or at the Versions of the doc page
export const PlaceKeys = observer(function PlaceKeys({ store }) {
	const reason = store.keyReasonGet() || (store.rootList.some((root) => root.kind === 'docPage') ? '' : 'The account has no doc page yet: a push key pushes versions of one');
	return (
		<PlaceKeyList
			store={store} grantTextGet={(grant) => store.keyGrantText(grant)}
			says="What lets a program push versions as your account, without a session: the command line of react-doc on a desk, a job of a ci. A key opens the versions of one doc page, or of every doc page of a vault, and nothing else. Its token is shown once, when it is made."
			emptyText="No key yet. New push key makes one for a doc page: its token is shown once."
		>
			<button type="button" className="doc-button" disabled={Boolean(reason)} title={reason || 'Pick the doc page the key pushes versions of'} onClick={(event) => store.menuOpen({ kind: 'keyNewPick', point: menuPointOf(event.currentTarget) })}>
				<KeyRound size={12} aria-hidden="true" /><span>New push key</span><ChevronDown size={12} aria-hidden="true" />
			</button>
		</PlaceKeyList>
	);
});

export { RowMenuButton, snapshotLabelGet };
