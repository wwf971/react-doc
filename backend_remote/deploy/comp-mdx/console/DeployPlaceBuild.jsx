import { observer } from 'mobx-react-lite';
import { Ban, Download, File, Folder, Info, Send } from 'lucide-react';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { timeTextDisplay } from '@wwf971/react-doc';
import { LinkButton, PlaceHead, SectionHead } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellIcon, CellNumber, CellText, Fact, FactGrid, RemoteTable, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import { BUILD_STATE_BY_ID, buildIsOpen, buildVersionText, buildWhoText, countText, placeBuild, sizeText, toolchainText } from './deploy-format.js';
import { BuildState, HistoryList, RowMenuButton } from './DeployPiece.jsx';
import { deploymentGo } from './DeployPlaceTop.jsx';

// One build: what one deployment was at one moment, built. Its facts (what it was made of, who
// made it, what came out), then, one view at a time in a box of one height: the files of its
// bundle a folder at a time (the folder is the place: the path bar walks it), what was not as
// expected and built all the same (its notes), and how it went (its history).

const VIEW_LIST = [{ value: 'file', label: 'Files' }, { value: 'note', label: 'Notes' }, { value: 'history', label: 'History' }];

export const PlaceBuild = observer(function PlaceBuild({ store, go, buildId, pathList }) {
	const read = store.buildGet(buildId);
	const { build } = read;
	if (!build) {
		return (
			<div className="doc-console-place">
				{read.state === 'error' ? <div className="doc-note" data-error>{read.message}</div> : <div className="doc-status">Reading the build</div>}
			</div>
		);
	}
	const isOpen = buildIsOpen(build);
	const isBuilt = build.status === 'built';
	const view = pathList.length > 0 ? 'file' : store.buildView;
	const source = build.source ?? {};
	const environment = build.environment ?? {};
	const portal = build.param?.portal;
	const libraryList = environment.libraryList ?? [];
	const noteList = build.noteList ?? [];
	const notBuilt = isBuilt ? '' : isOpen ? 'It is not ended yet' : `It was not built (${build.status})`;
	return (
		<div className="doc-console-place">
			<PlaceHead title={`Build of ${build.deploymentName}`} says={isOpen ? `${buildWhoText(build)}. The console asks again by itself until it is ended.` : ''}>
				<BuildState build={build} />
				{isOpen ? (
					<button type="button" className="doc-button" title="Stop it: a build that waits or is with a builder is canceled" onClick={() => void store.buildCancel(build)}>
						<Ban size={12} aria-hidden="true" /><span>Cancel</span>
					</button>
				) : (
					<button type="button" className="doc-button" data-primary disabled={Boolean(notBuilt)} title={notBuilt || 'Place this build at a target'} onClick={() => store.dialogOpen({ kind: 'place', deploymentId: build.deploymentId, buildId })}>
						<Send size={12} aria-hidden="true" /><span>Place at…</span>
					</button>
				)}
				<button type="button" className="doc-button" disabled={Boolean(notBuilt)} title={notBuilt || 'Download its bundle: one zip of what was built'} onClick={() => void store.buildDownload(buildId, 'bundle')}>
					<Download size={12} aria-hidden="true" /><span>Download</span>
				</button>
				<RowMenuButton title="More of this build" onOpen={(point) => store.menuOpen({ kind: 'build', id: buildId, point, isOpenLeftOut: true })} />
			</PlaceHead>
			{build.status === 'failed' && build.message ? <div className="doc-note" data-error>{build.message}</div> : null}
			<FactGrid>
				<Fact label="Deployment"><LinkButton title="Open this deployment" onClick={() => deploymentGo(store, go, build.deploymentId, 'build')}>{build.deploymentName}</LinkButton></Fact>
				<Fact label="Asked">{timeTextDisplay(build.timeCreated)}</Fact>
				<Fact label="Ended">{build.timeEnded ? timeTextDisplay(build.timeEnded) : 'not yet'}</Fact>
				<Fact label="Builder" title={toolchainText(build.builder?.toolchain) || undefined}>{buildWhoText(build) || '—'}</Fact>
				<Fact label="Source" title={(source.mountList ?? []).map((mount) => `${mount.alias}: ${mount.name}, revision ${mount.revision}${mount.isMain ? ', the main doc page' : ''}`).join('\n') || undefined}>
					{source.revision === undefined ? `${source.name ?? source.workspaceName ?? ''} · being read` : `${source.name} · revision ${source.revision} · ${countText(source.fileCount ?? 0, 'file', 'files')}`}
				</Fact>
				<Fact label="Versions" title={(source.mountList ?? []).map((mount) => `${mount.alias}: ${mount.name}, ${mount.version ? `version ${mount.version}` : `as it was, at revision ${mount.revision}`}`).join('\n') || undefined}>
					{source.mountList ? buildVersionText(source) : '—'}
				</Fact>
				<Fact label="Environment" title={libraryList.map((library) => `${library.libraryName}: revision ${library.revision}`).join('\n') || "no library: the builder's own"}>
					{environment.name ? `${environment.name} · ${libraryList.length ? countText(libraryList.length, 'library', 'libraries') : "the builder's own"}` : '—'}
				</Fact>
				<Fact label="Result" title={build.result ? `its zip: ${sizeText(build.result.zipSize)}` : undefined}>{build.result ? `${countText(build.result.fileCount, 'file', 'files')} · ${sizeText(build.result.size)}` : '—'}</Fact>
				<Fact label="Portals" title={portal ? `${portal.hiddenList?.length ? `hidden: ${portal.hiddenList.join(', ')}` : 'none hidden'}\nthe address opens: ${portal.defaultId || 'the documents'}\nthe switcher of portals: ${portal.isSwitcherOn ? 'offered' : 'not offered'}` : undefined}>
					{portal ? (portal.hiddenList?.length ? `${countText(portal.hiddenList.length, 'portal', 'portals')} hidden` : 'every portal') : '—'}
				</Fact>
				<Fact label="Placed" title="how many releases placed this build">{build.releaseCount ? `${build.releaseCount} ${build.releaseCount === 1 ? 'time' : 'times'}` : 'never'}</Fact>
			</FactGrid>
			<SectionHead>
				<SegmentedControl
					data={{ valueSelected: view, segList: VIEW_LIST.map((one) => (one.value === 'note' ? { ...one, label: `Notes ${noteList.length}` } : one)) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => {
						if (eventType !== 'valueSelectedChange') return;
						store.buildViewSet(eventData.valueSelected);
						if (pathList.length > 0) go(placeBuild('build', buildId));
					}}
				/>
				{view === 'file' && isBuilt ? <span className="doc-console-section-says" title="the folder shown, from the top of the bundle">/{pathList.join('/')}</span> : null}
				{view === 'note' ? <span className="doc-console-section-says">what was not as expected, and built all the same</span> : null}
				{view === 'history' ? <span className="doc-console-section-says">how it went, the latest first</span> : null}
			</SectionHead>
			{view === 'file' ? (isBuilt ? <BuildFileTable store={store} go={go} buildId={buildId} pathList={pathList} /> : <div className="doc-note">{notBuilt}: a bundle is kept once a build was built.</div>) : null}
			{view === 'note' ? (
				<div className="doc-console-list remote-deploy-tight remote-deploy-fill">
					{noteList.length === 0 ? <div className="doc-console-list-empty">{isOpen ? 'Nothing was said of it yet.' : 'Nothing was said of it: everything was as the environment expects.'}</div> : null}
					{noteList.map((note, index) => (
						<div key={index} className="doc-console-list-row">
							<Info size={14} aria-hidden="true" className="remote-deploy-info" />
							<span className="remote-deploy-grow doc-console-wrap">{note}</span>
						</div>
					))}
				</div>
			) : null}
			{view === 'history' ? (
				<HistoryList
					store={store} historyList={build.statusHistory} other="a builder, or the service"
					itemRender={(one) => <StatusBadge status={one.status} tone={BUILD_STATE_BY_ID[one.status]?.tone ?? 'plain'} />}
				/>
			) : null}
		</div>
	);
});

// the files of a folder of a bundle: a click enters a folder
const BuildFileTable = observer(function BuildFileTable({ store, go, buildId, pathList }) {
	const read = store.buildFileListGet(buildId, pathList.join('/'));
	const columnList = [
		{ id: 'name', label: 'Name', width: 420, render: (item) => <CellIcon Icon={item.kind === 'dir' ? Folder : File} kind={item.kind}><CellText text={item.name} /></CellIcon> },
		{ id: 'kind', label: 'Kind', width: 110, render: (item) => <CellText text={item.kind === 'dir' ? 'folder' : 'file'} isMuted /> },
		{ id: 'count', label: 'Files below', width: 110, align: 'right', render: (item) => <CellNumber text={item.kind === 'dir' ? String(item.fileCount ?? '') : ''} /> },
		{ id: 'size', label: 'Size', width: 100, align: 'right', render: (item) => <CellNumber text={sizeText(item.size)} /> },
	];
	if (read.state === 'error') {
		return (
			<div className="doc-note" data-error>
				{read.message}{' '}
				{pathList.length ? <LinkButton onClick={() => go(placeBuild('build', buildId, pathList.slice(0, -1)))}>Go up</LinkButton> : null}
			</div>
		);
	}
	return (
		<RemoteTable
			store={store} tableId="buildFile" columnList={columnList} rowList={read.itemList ?? []} rowIdGet={(item) => item.name}
			emptyText={read.state === 'loading' ? 'Reading the folder' : 'The bundle holds no file here.'}
			onRowClick={(item) => { if (item.kind === 'dir') go(placeBuild('build', buildId, [...pathList, item.name])); }}
		/>
	);
});
