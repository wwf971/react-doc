import { useEffect, useRef } from 'react';
import { observer } from 'mobx-react-lite';
import { ChevronDown, Eye, Hammer, PencilOff, RefreshCw, Send, TriangleAlert } from 'lucide-react';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { timeTextDisplay } from '@wwf971/react-doc';
import { menuPointOf } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { RemoteNameList } from '../../../console/comp-mdx/kit/RemoteNameList.jsx';
import { LinkButton, PlaceHead, SectionHead, timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellNumber, CellText, CellTwoLine, Fact, FactGrid, RemoteTable, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import {
	AUDIENCE_SAYS_BY_ID, DEPLOYMENT_PROBLEM_BY_KIND, NEED_STATE_BY_ID, RELEASE_TONE_BY_ID, countText, editAudienceLabelGet, pinText, placeBuild,
	portalRowListBuild, portalShownSet,
} from './deploy-format.js';
import { AddressLink, BuildState, RowMenuButton, ToneBadge } from './DeployPiece.jsx';
import { BuildTable, productGo } from './DeployPlaceTop.jsx';

// One deployment: one workspace of the vault under one environment. Its facts, then what is said
// and done about it, one view at a time in a box of one height: who sees it (and, apart from it,
// who edits it), which portals a build shows, what the workspace needs against what its
// environment provides, its builds, and where it is placed. Each view draws the state of the
// console (DeployStore) and asks it for what a click does.

const VIEW_LIST = [
	{ value: 'access', label: 'Who sees it' },
	{ value: 'portal', label: 'Portals' },
	{ value: 'check', label: 'Check' },
	{ value: 'build', label: 'Builds' },
	{ value: 'place', label: 'Placed' },
];

export const PlaceDeployment = observer(function PlaceDeployment({ store, go, deploymentId }) {
	const deployment = store.deploymentGet(deploymentId);
	const environmentRef = useRef(null);
	// what it needs is read when the place opens, and by the button of the check
	useEffect(() => { void store.checkRead(deploymentId); }, [store, deploymentId]);
	if (!deployment) return null;
	const view = VIEW_LIST.some((one) => one.value === store.deploymentView) ? store.deploymentView : 'access';
	const buildRead = store.buildListOfDeployment(deploymentId);
	const checkRead = store.checkGet(deploymentId);
	const build = deployment.buildLatest;
	const placeCount = deployment.placeList?.length ?? 0;
	const countByView = { build: buildRead.buildList.length, place: placeCount };
	const unbuildable = checkRead.check && !checkRead.check.isBuildable ? 'A build would have nothing to build: the check says why' : '';
	const unplaceable = deployment.buildReady ? '' : 'Nothing of it was built yet: build it first';
	return (
		<div className="doc-console-place">
			<PlaceHead title={deployment.name} says={deployment.note}>
				<BuildState build={build} />
				<RowMenuButton title="More of this deployment" onOpen={(point) => store.menuOpen({ kind: 'deployment', id: deploymentId, point, isOpenLeftOut: true })} />
			</PlaceHead>
			<FactGrid>
				<Fact label="Workspace" title="a workspace of the vault, named and not held: it may change or be removed there">{deployment.source?.workspaceName}</Fact>
				<Fact label="Environment">
					<button
						ref={environmentRef} type="button" className="doc-console-link remote-deploy-inline" title="The environment it is built under: choose another, or open this one"
						onClick={() => store.menuOpen({ kind: 'environmentPick', id: deploymentId, point: menuPointOf(environmentRef.current) })}
					>
						<span title={deployment.environmentOwner ? `An environment of ${deployment.environmentOwner.userName || deployment.environmentOwner.userId}, offered to the workspaces made of ${deployment.source?.templateName || 'its template'}` : undefined}>
							{deployment.environmentName}{deployment.environmentOwner ? ` · of ${deployment.environmentOwner.userName || 'the owner of its template'}` : ''}
						</span><ChevronDown size={12} aria-hidden="true" />
					</button>
				</Fact>
				<Fact label="It builds" title="which versions of its doc pages a build reads: what they hold now, or one version of each">
					<button type="button" className="doc-console-link remote-deploy-inline" title="Choose what a build reads of its doc pages: what they hold now, the latest version of each, or versions chosen" onClick={() => store.dialogOpen({ kind: 'deploymentVersion', deploymentId })}>
						<span>{pinText(deployment.pin, store.mountListOf(deploymentId))}</span><ChevronDown size={12} aria-hidden="true" />
					</button>
				</Fact>
				<Fact label="Latest build">
					{build ? <LinkButton title="Open this build" onClick={() => go(placeBuild('build', build.buildId))}>{build.status} · {timeShort(build.timeEnded || build.timeCreated)}</LinkButton> : 'none yet'}
				</Fact>
				<Fact label="Who sees it">{store.audienceLabelGet(deployment.access?.view?.audience)}</Fact>
				<Fact label="Who edits it" title="at a static site, what it shows is edited in the vault">{editAudienceLabelGet(deployment.access?.edit?.audience)}</Fact>
				<Fact label="Changed">{timeTextDisplay(deployment.timeUpdated)}</Fact>
				{deployment.productList?.length ? (
					<Fact label="Part of" title="the products that name it as a part: it is not removed while one does">
						<span className="remote-deploy-inline">
							{deployment.productList.map((one) => <LinkButton key={`${one.productId}:${one.path}`} title={`The product ${one.name}: it is its part at /${one.path}`} onClick={() => productGo(store, go, one.productId, 'part')}>{one.name}{` at /${one.path}`}</LinkButton>)}
						</span>
					</Fact>
				) : null}
			</FactGrid>
			<SectionHead>
				<SegmentedControl
					data={{ valueSelected: view, segList: VIEW_LIST.map((one) => (countByView[one.value] === undefined ? one : { ...one, label: `${one.label} ${countByView[one.value]}` })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') store.deploymentViewSet(eventData.valueSelected); }}
				/>
				<span className="remote-deploy-act">
					{view === 'check' ? (
						<button type="button" className="doc-button" disabled={checkRead.state === 'loading'} title={checkRead.state === 'loading' ? 'It is being read' : 'Read the workspace and the environment again'} onClick={() => void store.checkRead(deploymentId)}>
							<RefreshCw size={12} aria-hidden="true" className={checkRead.state === 'loading' ? 'doc-spin' : undefined} /><span>Check again</span>
						</button>
					) : null}
					{view === 'build' ? (
						<button type="button" className="doc-button" data-primary disabled={Boolean(unbuildable)} title={unbuildable || 'Freeze what the workspace is now, and have a builder build it'} onClick={() => void store.buildCreate(deployment)}>
							<Hammer size={12} aria-hidden="true" /><span>Build</span>
						</button>
					) : null}
					{view === 'place' ? (
						<button type="button" className="doc-button" data-primary disabled={Boolean(unplaceable)} title={unplaceable || 'Place a build of it at a target'} onClick={() => store.dialogOpen({ kind: 'place', deploymentId })}>
							<Send size={12} aria-hidden="true" /><span>Place at…</span>
						</button>
					) : null}
				</span>
			</SectionHead>
			{view === 'access' ? <AccessView store={store} deployment={deployment} /> : null}
			{view === 'portal' ? <PortalView store={store} deployment={deployment} /> : null}
			{view === 'check' ? <CheckView store={store} deployment={deployment} /> : null}
			{view === 'build' ? (
				<BuildTable
					store={store} go={go} tableId="deploymentBuild" rowList={buildRead.buildList}
					emptyText={buildRead.state === 'loading' && buildRead.buildList.length === 0 ? 'Reading its builds' : 'Not built yet. Build freezes what the workspace is now, and a builder builds it.'}
				/>
			) : null}
			{view === 'place' ? <PlaceTable store={store} go={go} deployment={deployment} /> : null}
		</div>
	);
});

// ----------------------------------------------------------------------- who sees it

// two questions, drawn as two: who sees what is placed (set here, at any time), and who changes
// what is shown there (nobody, at a static site)
const AccessView = observer(function AccessView({ store, deployment }) {
	const view = deployment.access?.view ?? {};
	const memberList = view.memberList ?? [];
	const roleList = view.roleList ?? [];
	const limit = store.limitGet('memberCountMax', 200);
	// the whole of who sees it is sent with every change: the audience, the people, the roles
	const set = (patch) => void store.deploymentAccessSet(deployment, { audience: view.audience, memberList, roleList, ...patch });
	const isMember = view.audience === 'member';
	return (
		<div className="remote-deploy-pane remote-deploy-pair">
			<section className="remote-deploy-box" aria-label="Who sees it">
				<div className="doc-console-section">
					<span className="doc-console-section-title"><Eye size={14} aria-hidden="true" />Who sees it</span>
					<span className="doc-console-section-says">who opens what is placed</span>
					<span className="remote-deploy-act">
						<LinkButton title="Every change of who sees it: when, and by whom" onClick={() => store.dialogOpen({ kind: 'viewHistory', deploymentId: deployment.deploymentId })}>History</LinkButton>
					</span>
				</div>
				<div className="remote-deploy-scroll-x">
					<SegmentedControl
						data={{ valueSelected: view.audience, segList: store.audienceList.map((one) => ({ value: one.id, label: one.label })) }}
						config={{ widthModeSegment: 'auto' }}
						onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange' && eventData.valueSelected !== view.audience) set({ audience: eventData.valueSelected }); }}
					/>
				</div>
				<div className="doc-note remote-deploy-says">{AUDIENCE_SAYS_BY_ID[view.audience] ?? ''} Every target it is placed at answers the new way within seconds: nothing is built or placed again, and a visitor let in before is asked again.</div>
				<div className="remote-deploy-pair is-even" data-muted={isMember ? undefined : ''}>
					<RemoteNameList
						title="People" says={isMember ? 'each by a user name, an email or a user id' : 'counted while the people listed see it'} list={memberList} limit={limit} countOther={roleList.length}
						placeholder="user name, email or user id" word="account" onSet={(list) => set({ memberList: list })}
					/>
					<RemoteNameList
						title="Roles" says={isMember ? 'an account holding one of them sees it' : 'counted while the people listed see it'} list={roleList} limit={limit} countOther={memberList.length}
						placeholder="a role of the identity provider" word="role" onSet={(list) => set({ roleList: list })}
					/>
				</div>
			</section>
			<section className="remote-deploy-box" aria-label="Who edits it">
				<div className="doc-console-section">
					<span className="doc-console-section-title"><PencilOff size={14} aria-hidden="true" />Who edits it</span>
					<span className="doc-console-section-says">who changes what is shown there</span>
				</div>
				<div className="remote-deploy-big">{editAudienceLabelGet(deployment.access?.edit?.audience)}</div>
				<div className="doc-note remote-deploy-says">Nobody at a static site: a target serves what was built. What it shows is edited in the vault, by the account that holds the workspace, and shown by the next build.</div>
				<FactGrid isSingle>
					{(store.service.data?.targetTypeList ?? []).map((type) => (
						<Fact key={type.id} label={`At a ${type.label.toLowerCase()}`} title="who may edit at a target of this type, as the service says it">{(type.editAudienceList ?? []).map(editAudienceLabelGet).join(', ')}</Fact>
					))}
				</FactGrid>
			</section>
		</div>
	);
});

// -------------------------------------------------------------------------- portals

// which portals of the workspace a build shows, which one the address opens, and whether the
// page offers its switcher. A change is kept at once, and shows with the next build
const PortalView = observer(function PortalView({ store, deployment }) {
	const portal = { mode: 'all', shownList: [], defaultId: '', isSwitcherOn: true, ...(deployment.portal ?? {}) };
	const read = store.checkGet(deployment.deploymentId);
	const knownList = read.check?.portalList;
	const rowList = portalRowListBuild(portal, knownList);
	const isListed = portal.mode === 'listed';
	const set = (next) => void store.deploymentPortalSet(deployment, { mode: next.mode, shownList: next.shownList, defaultId: next.defaultId, isSwitcherOn: next.isSwitcherOn });
	// "only the ones chosen" starts from every portal there is, so that choosing is taking some out
	const modeSet = (mode) => set({ ...portal, mode, shownList: mode === 'listed' && portal.shownList.length === 0 ? (knownList ?? []).map((one) => one.portalId) : portal.shownList });
	const radioName = `remote-deploy-portal-default-${deployment.deploymentId}`;
	return (
		<div className="remote-deploy-pane">
			<div className="doc-console-section">
				<SegmentedControl
					data={{ valueSelected: portal.mode, segList: (store.service.data?.portalModeList ?? []).map((one) => ({ value: one.id, label: one.label })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange' && eventData.valueSelected !== portal.mode) modeSet(eventData.valueSelected); }}
				/>
				<label className="remote-deploy-check" title="Whether the page offers its switcher of portals, at its top left">
					<input type="checkbox" checked={portal.isSwitcherOn} onChange={(event) => set({ ...portal, isSwitcherOn: event.target.checked })} />
					<span>The page offers its switcher of portals</span>
				</label>
			</div>
			{read.state === 'error' ? <div className="doc-note" data-error>The portals of the workspace could not be read: {read.message}</div> : null}
			<div className="doc-console-list remote-deploy-tight remote-deploy-fill">
				<div className="doc-console-list-row">
					<span className="remote-deploy-check-slot" />
					<CellTwoLine main="The documents" sub="what a page opens when no portal is chosen" />
					<label className="remote-deploy-check" title="The address opens the documents">
						<input type="radio" name={radioName} checked={portal.defaultId === ''} onChange={() => set({ ...portal, defaultId: '' })} /><span>the address opens it</span>
					</label>
				</div>
				{rowList.map((row) => {
					const hiddenReason = row.isShown ? '' : 'A hidden portal is not opened by the address: show it first';
					return (
						<div key={row.portalId} className="doc-console-list-row" data-muted={row.isShown ? undefined : ''}>
							<span className="remote-deploy-check-slot">
								<input
									type="checkbox" checked={row.isShown} disabled={!isListed} aria-label={`Show ${row.label}`}
									title={isListed ? (row.isShown ? 'Shown: a click hides it' : 'Hidden: a click shows it') : 'Every portal is shown. Choose "Only the ones chosen" to hide some'}
									onChange={(event) => set(portalShownSet(portal, row.portalId, event.target.checked))}
								/>
							</span>
							<CellTwoLine main={row.label} sub={row.of} title={row.portalId} />
							<label className="remote-deploy-check" title={hiddenReason || `The address opens ${row.label}`}>
								<input type="radio" name={radioName} checked={portal.defaultId === row.portalId} disabled={Boolean(hiddenReason)} onChange={() => set({ ...portal, defaultId: row.portalId })} /><span>the address opens it</span>
							</label>
						</div>
					);
				})}
				{!knownList && read.state === 'loading' ? <div className="doc-console-list-empty">Reading the portals of the workspace</div> : null}
			</div>
			<div className="doc-note">It shows with the next build. A hidden portal is neither listed nor opened by its address, and its code is still in what was built: it is out of sight, not secret.</div>
		</div>
	);
});

// ---------------------------------------------------------------------------- check

// what the workspace needs, against what its environment provides: whether a build has something
// to build, what is said of it, and every package and type the doc pages name
const CheckView = observer(function CheckView({ store, deployment }) {
	const read = store.checkGet(deployment.deploymentId);
	const check = read.check;
	if (!check) return read.state === 'error' ? <div className="doc-note" data-error>{read.message}</div> : <div className="doc-status">Reading what it needs</div>;
	const libraryById = new Map((check.environment?.libraryList ?? []).map((library) => [library.libraryId, library]));
	const mountList = check.source?.mountList ?? [];
	const libraryList = check.environment?.libraryList ?? [];
	const columnList = [
		{ id: 'name', label: 'It needs', width: 260, render: (need) => <CellText text={need.name} /> },
		{ id: 'kind', label: 'Kind', width: 100, render: (need) => <CellText text={need.kind} isMuted /> },
		{ id: 'by', label: 'Needed by', width: 200, render: (need) => <CellText text={(need.byList ?? []).join(', ')} title="the doc pages naming it, by their alias in the workspace" /> },
		{ id: 'state', label: 'State', width: 110, render: (need) => <StatusBadge status={need.state} tone={NEED_STATE_BY_ID[need.state]?.tone ?? 'plain'} title={NEED_STATE_BY_ID[need.state]?.says} /> },
		{ id: 'library', label: 'Library asked', width: 240, render: (need) => <CellText text={libraryById.get(need.libraryId)?.libraryName ?? ''} isMuted title="the library of the environment of that type" /> },
	];
	return (
		<>
			{read.state === 'error' ? <div className="doc-note" data-error>It could not be read again: {read.message}</div> : null}
			<FactGrid>
				<Fact label="A build">
					<StatusBadge status={check.isBuildable ? 'ready' : 'failed'} label={check.isBuildable ? 'has something to build' : 'has nothing to build'} tone={check.isBuildable ? 'ok' : 'error'} title="What is missing or unknown does not stop a build: it is said" />
				</Fact>
				<Fact label="Workspace" title="the revision of its files, and of its mounts">{check.source?.name} · revision {check.source?.revision}</Fact>
				<Fact label="Mounts" title={mountList.map((mount) => `${mount.alias}: ${mount.name}, revision ${mount.revision}, ${mount.state}${mount.isMain ? ', the main doc page' : ''}`).join('\n')}>
					{mountList.length ? mountList.map((mount) => `${mount.alias}${mount.state && mount.state !== 'active' ? ` (${mount.state})` : ''}`).join(', ') : 'no doc page'}
				</Fact>
				<Fact
					label="Environment"
					title={libraryList.map((library) => `${library.libraryName}: revision ${library.revision}${library.isFound ? (library.revisionLatest > library.revision ? `, revision ${library.revisionLatest} exists` : '') : ', no longer exposed'}`).join('\n') || "no library: the builder's own"}
				>
					{check.environment?.name} · {libraryList.length ? countText(libraryList.length, 'library', 'libraries') : "the builder's own"}
				</Fact>
			</FactGrid>
			{check.problemList?.length ? (
				<div className="doc-console-list remote-deploy-tight remote-deploy-problem">
					{check.problemList.map((problem, index) => (
						<div key={index} className="doc-console-list-row">
							<TriangleAlert size={14} aria-hidden="true" className="remote-deploy-warn" />
							<CellTwoLine main={problem.message} sub={DEPLOYMENT_PROBLEM_BY_KIND[problem.kind]?.todo ?? [problem.alias, problem.path].filter(Boolean).join(' · ')} title={problem.message} />
						</div>
					))}
				</div>
			) : null}
			<MountVersionList store={store} deployment={deployment} mountList={mountList} pin={check.source?.pin ?? deployment.pin} />
			<RemoteTable
				store={store} tableId="deploymentNeed" columnList={columnList} rowList={check.needList ?? []} rowIdGet={(need) => `${need.kind}:${need.name}`}
				emptyText="Its doc pages name no package and no type of a frontend object."
			/>
		</>
	);
});

// the doc pages its workspace mounts, each with the version a build reads of it (named, or what it
// holds now), its latest version, and the one it holds now. A click opens the choice of versions
const MountVersionList = observer(function MountVersionList({ store, deployment, mountList, pin }) {
	if (mountList.length === 0) return null;
	const isPinned = pin?.mode === 'version';
	const open = () => store.dialogOpen({ kind: 'deploymentVersion', deploymentId: deployment.deploymentId });
	return (
		<div className="doc-console-list remote-deploy-tight remote-deploy-mount">
			{mountList.map((mount) => {
				const named = Number(pin?.versionByDocPageId?.[mount.docPageId]) || 0;
				const builds = !isPinned ? `what it holds now (revision ${mount.revision})` : named ? `version ${named}` : 'no version named';
				const isOlder = isPinned && named && mount.versionLast > named;
				return (
					<button key={mount.docPageId} type="button" className="doc-console-list-row remote-deploy-mount-row" title="Choose what a build reads of its doc pages" onClick={open}>
						<CellTwoLine main={mount.name} sub={`${mount.alias}${mount.isMain ? ' · the main doc page' : ''}${mount.state && mount.state !== 'active' ? ` · ${mount.state}` : ''}`} />
						<span className="remote-deploy-mount-col" data-tone={isPinned && !named ? 'error' : undefined}>
							<span className="doc-console-cell-sub">a build reads</span><span>{builds}</span>
						</span>
						<span className="remote-deploy-mount-col" data-tone={isOlder ? 'warn' : undefined} title={isOlder ? `Version ${mount.versionLast} is newer than the one named` : undefined}>
							<span className="doc-console-cell-sub">the latest</span><span>{mount.versionLast ? `version ${mount.versionLast}` : 'none yet'}</span>
						</span>
						<span className="remote-deploy-mount-col">
							<span className="doc-console-cell-sub">it holds now</span><span>{mount.versionAt ? `version ${mount.versionAt}` : mount.versionLast ? 'changes since' : 'what no version holds'}</span>
						</span>
					</button>
				);
			})}
		</div>
	);
});

// --------------------------------------------------------------------------- placed

// where it is placed: every target that shows a build of it, with the address people open
const PlaceTable = observer(function PlaceTable({ store, go, deployment }) {
	const columnList = [
		{ id: 'target', label: 'Target', width: 180, render: (place) => <CellText text={place.targetName} /> },
		{
			id: 'as', label: 'Shown as', width: 180,
			// alone, as what the target shows; or as a part of the product the target was made for
			render: (place) => (place.productId
				? <CellText text={`${store.productGet(place.productId)?.name ?? 'a product'} · the part at /${place.path}`} title="the target shows a product: this deployment is one of its parts, seen by who holds the role of the product" />
				: <CellText text="what the target shows" isMuted />),
		},
		{ id: 'url', label: 'Address', width: 340, render: (place) => <AddressLink url={place.url} /> },
		{
			id: 'name', label: 'Names given', width: 220,
			render: (place) => {
				const addressList = store.targetGet(place.targetId)?.addressList ?? [];
				return addressList.length ? <span className="remote-deploy-inline">{addressList.map((address) => <AddressLink key={address.addressId} url={address.url} isShort />)}</span> : <CellText text="none" isMuted />;
			},
		},
		{ id: 'state', label: 'State', width: 100, render: (place) => <ToneBadge status={place.status} toneById={RELEASE_TONE_BY_ID} /> },
		{
			id: 'build', label: 'Build', width: 150,
			render: (place) => <CellText text={place.buildId === deployment.buildReady?.buildId ? 'the latest built' : 'an older build'} isMuted={place.buildId === deployment.buildReady?.buildId} title="which build of it the target shows" />,
		},
		{ id: 'time', label: 'Since', width: 130, render: (place) => <CellNumber text={timeShort(place.time)} /> },
	];
	return (
		<RemoteTable
			store={store} tableId="deploymentPlace" columnList={columnList} rowList={deployment.placeList ?? []} rowIdGet={(place) => `${place.targetId}:${place.path ?? ''}`}
			emptyText={deployment.buildReady ? 'Placed nowhere yet. Place at… puts a build of it at a target.' : 'Placed nowhere yet. A build that was built is placed at a target.'}
			onRowClick={(place) => go(placeBuild('target', place.targetId))}
			onRowMenu={(place, point) => store.menuOpen({ kind: 'place', id: place.targetId, deploymentId: deployment.deploymentId, point })}
		/>
	);
});
