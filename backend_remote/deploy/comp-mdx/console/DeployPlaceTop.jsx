import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { AppWindow, ChevronDown, Globe, Hammer, LayoutGrid, Library, Package, Rocket } from 'lucide-react';
import { menuPointOf } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { AddButton, PlaceHead, timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellNumber, CellText, CellTwoLine, FactGrid, RemoteTable, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import {
	BUILD_STATE_BY_ID, buildIsOpen, buildVersionText, buildWhoText, countText, laneListBuild, libraryListText, placeBuild, productLaneListBuild,
	productVersionListBuild, sizeText, urlShortText, versionListText,
} from './deploy-format.js';
import { AddressLink, BuildState, LaneLink, LaneNode, RowMenuButton } from './DeployPiece.jsx';
import { ProductFlow, ProductPlaceButton } from './DeployProductFlow.jsx';

// The places of the console above a thing: what the account holds with how it holds together (the
// top: a lane per product, a lane per deployment), and the lists of its deployments, environments,
// targets and latest builds. Each place draws the state of the console (DeployStore) and asks it
// for what a click does; where the reader is belongs to the console (go).

// a new environment or target is made at once, with the next free name, and opened: its name is changed later
export async function environmentNew(store, go) {
	const result = await store.environmentCreate();
	if (result.code === 0) go(placeBuild('environment', result.data.environment.environmentId));
}

export async function targetNew(store, go) {
	const result = await store.targetCreate();
	if (result.code === 0) go(placeBuild('target', result.data.target.targetId));
}

// a new product is made at once too: no part, no role, no way in of its own; its place says what it lacks
export async function productNew(store, go) {
	const result = await store.productCreate();
	if (result.code === 0) go(placeBuild('product', result.data.product.productId));
}

// a product at one of its views: its ways in, its parts, its targets, its check
export function productGo(store, go, productId, view) {
	if (view) store.productViewSet(view);
	go(placeBuild('product', productId));
}

// the button that makes a target: at once when the account has no product (a target of one
// deployment is the one kind there is to make); else from a menu that says which kind
export function TargetNewButton({ store, go }) {
	if (store.productList.length === 0) return <AddButton label="New target" title="A new target, made at once with an address of its own, and opened" onClick={() => void targetNew(store, go)} />;
	return (
		<button type="button" className="doc-button" title="A new target, made at once with an address of its own: of one deployment, or of a product" onClick={(event) => store.menuOpen({ kind: 'targetNew', point: menuPointOf(event.currentTarget) })}>
			<span>New target</span><ChevronDown size={12} aria-hidden="true" />
		</button>
	);
}

// a deployment at one of its views: who sees it, its portals, its check, its builds, where it is placed
export function deploymentGo(store, go, deploymentId, view) {
	if (view) store.deploymentViewSet(view);
	go(placeBuild('deployment', deploymentId));
}

// ----------------------------------------------------------------------------- the top

// a fact that is a way into a place: the whole row is the button
function FactLink({ label, title, onClick, children }) {
	return (
		<button type="button" className="doc-fact remote-deploy-fact-link" title={title} onClick={onClick}>
			<span className="doc-fact-label">{label}</span>
			<span className="doc-fact-value">{children}</span>
		</button>
	);
}

// whether one of the two services the deployment service stands on was reached, and what it holds
function Reach({ read, part, holds }) {
	const one = read[part];
	if (!one) return read.state === 'error' ? <StatusBadge status="failed" label="not asked" tone="error" /> : <CellText text="asking" isMuted />;
	if (!one.isReached) return <StatusBadge status="failed" label="not reached" tone="error" />;
	return <span className="remote-deploy-inline"><StatusBadge status="ready" label="reached" tone="ok" /><span className="doc-console-cell-sub">{holds(one)}</span></span>;
}

// the top of the console: for every product one lane (who is let in, the parts it shows, the
// targets made for it), and for every deployment one lane, its workspace and its environment, what
// they were last built into, and the targets that is placed at. It says how things hold together
// before any list is read.
export const PlaceTop = observer(function PlaceTop({ store, go }) {
	const source = store.sourceGet();
	// what the other two services hold is asked again whenever the top opens
	useEffect(() => { void store.sourceRead(); }, [store]);
	const laneList = laneListBuild({
		deploymentList: store.deploymentList, environmentList: store.environmentList, targetList: store.targetList, workspaceList: source.vault?.workspaceList ?? [],
	});
	const productLaneList = productLaneListBuild({ productList: store.productList, targetList: store.targetList, releaseList: store.releaseList });
	const productReason = store.productChangeReasonGet();
	const unreachedList = [['vault service', source.vault], ['code service', source.code]].filter(([, one]) => one && !one.isReached);
	const askTitle = 'Asked when this place opens. A click asks again.';
	return (
		<div className="doc-console-place remote-deploy-top">
			<PlaceHead
				title="What the account holds"
				says="A deployment is one workspace of the vault under one environment. A build freezes it, and a builder builds it. A release places a build at a target, the address people open. A product places deployments as one application for other people: who holds its role is let in, at its own ways in."
			>
				<AddButton label="New deployment" title="Pick a workspace of the vault and an environment" onClick={() => store.dialogOpen({ kind: 'deploymentNew' })} />
				<AddButton label="New product" isDisabled={Boolean(productReason)} title={productReason || 'A new product, made at once and opened: its parts, its role and its ways in are set there'} onClick={() => void productNew(store, go)} />
			</PlaceHead>
			<FactGrid>
				<FactLink label="Deployments" title="Open the deployments" onClick={() => go(placeBuild('deployment'))}>{store.deploymentList.length}</FactLink>
				<FactLink label="Products" title="Open the products: deployments placed as one application for other people" onClick={() => go(placeBuild('product'))}>{store.productList.length}</FactLink>
				<FactLink label="Environments" title="Open the environments: the choices of libraries a deployment is built under" onClick={() => go(placeBuild('environment'))}>{store.environmentList.length}</FactLink>
				<FactLink label="Targets" title="Open the targets: the addresses that show one build at a time" onClick={() => go(placeBuild('target'))}>{store.targetList.length}</FactLink>
				<FactLink label="Addresses" title="Open the addresses: the names of a domain given to targets and to the backend itself" onClick={() => go(placeBuild('address'))}>{store.addressList.length}</FactLink>
				<FactLink label="Vault service" title={source.vault?.message || askTitle} onClick={() => void store.sourceRead()}>
					<Reach read={source} part="vault" holds={(one) => countText(one.workspaceList.length, 'workspace', 'workspaces')} />
				</FactLink>
				<FactLink label="Code service" title={source.code?.message || askTitle} onClick={() => void store.sourceRead()}>
					<Reach read={source} part="code" holds={(one) => countText(one.libraryList.length, 'library exposed', 'libraries exposed')} />
				</FactLink>
			</FactGrid>
			{source.state === 'error' ? <div className="doc-note" data-error>What the vault service and the code service hold could not be asked: {source.message}</div> : null}
			{unreachedList.map(([word, one]) => (
				<div key={word} className="doc-note" data-error>The {word} was not reached: {one.message || 'no reason was given'}. What the account has here is still shown.</div>
			))}
			<div className="remote-deploy-lane-list">
				{/* the products first: what other people use; then what they are made of */}
				{productLaneList.length ? <div className="remote-deploy-group-title">Products</div> : null}
				{productLaneList.map((lane) => <ProductLane key={lane.product.productId} store={store} go={go} lane={lane} />)}
				{productLaneList.length ? <div className="remote-deploy-group-title">Deployments</div> : null}
				{laneList.length === 0 ? <div className="remote-deploy-empty">No deployment yet. Make one: pick a workspace of the vault and an environment.</div> : null}
				{laneList.map((lane) => <Lane key={lane.deployment.deploymentId} store={store} go={go} lane={lane} isVaultRead={Boolean(source.vault?.isReached)} />)}
			</div>
		</div>
	);
});

// the versions a part of a product is at, short: what its targets show, else what it names; '' for
// a part that builds what its doc pages hold now
export function productPartVersionText(store, product, part) {
	const one = productVersionListBuild(product).find((each) => each.path === part.path);
	if (!one || one.isLive) return '';
	return versionListText(one.versionByDocPageId, store.mountListOf(part.deploymentId), { isShort: true });
}

// the lane of a product: its name with what is done about it, then how it holds together. A
// click on a node goes to the thing: the product at the view that changes it, a deployment, a target
const ProductLane = observer(function ProductLane({ store, go, lane }) {
	const { product } = lane;
	const { productId } = product;
	return (
		<div className="remote-deploy-lane">
			<div className="remote-deploy-lane-head">
				<button type="button" className="remote-deploy-lane-name" title="Open this product" onClick={() => productGo(store, go, productId)}>
					<AppWindow size={15} aria-hidden="true" /><span>{product.name}</span>
				</button>
				<span className="doc-console-section-says">{product.says || product.note}</span>
				<span className="remote-deploy-act">
					<ProductPlaceButton store={store} lane={lane} />
					<RowMenuButton title="More of this product" onOpen={(point) => store.menuOpen({ kind: 'product', id: productId, point })} />
				</span>
			</div>
			<ProductFlow
				lane={lane} versionTextOf={(part) => productPartVersionText(store, product, part)}
				act={{
					role: () => productGo(store, go, productId),
					gate: () => productGo(store, go, productId, 'gate'),
					gateNone: () => productGo(store, go, productId, 'gate'),
					part: (part) => deploymentGo(store, go, part.deploymentId),
					partNone: () => productGo(store, go, productId, 'part'),
					target: (target) => go(placeBuild('target', target.targetId)),
					targetNone: () => productGo(store, go, productId, 'target'),
				}}
			/>
		</div>
	);
});

const Lane = observer(function Lane({ store, go, lane, isVaultRead }) {
	const { deployment, workspace, environment, build, placeList } = lane;
	const { deploymentId } = deployment;
	const isOpen = buildIsOpen(build);
	const workspaceSub = workspace ? `workspace of ${workspace.vaultName}` : isVaultRead ? 'the vault has no such workspace now' : 'workspace of the vault';
	return (
		<div className="remote-deploy-lane">
			<div className="remote-deploy-lane-head">
				<button type="button" className="remote-deploy-lane-name" title="Open this deployment" onClick={() => deploymentGo(store, go, deploymentId)}>
					<Rocket size={15} aria-hidden="true" /><span>{deployment.name}</span>
				</button>
				<span className="doc-console-section-says">{deployment.note}</span>
				<span className="remote-deploy-act">
					<button type="button" className="doc-button" title="Freeze what the workspace is now, and have a builder build it" onClick={() => void store.buildCreate(deployment)}>
						<Hammer size={12} aria-hidden="true" /><span>Build</span>
					</button>
					<RowMenuButton title="More of this deployment" onOpen={(point) => store.menuOpen({ kind: 'deployment', id: deploymentId, point })} />
				</span>
			</div>
			<div className="remote-deploy-lane-flow">
				<div className="remote-deploy-lane-col" data-col="source">
					<LaneNode
						Icon={LayoutGrid} name={deployment.source?.workspaceName || 'workspace'} sub={workspaceSub} tone={!workspace && isVaultRead ? 'error' : undefined}
						title={`The workspace ${deployment.source?.workspaceName ?? ''}: what it needs against its environment (the check of the deployment)`}
						onClick={() => deploymentGo(store, go, deploymentId, 'check')}
					/>
					<LaneNode
						Icon={Library} name={deployment.environmentName || 'environment'} sub={environment ? `environment · ${environment.libraryList.length ? countText(environment.libraryList.length, 'library', 'libraries') : "the builder's own"}` : 'environment'}
						title={`The environment ${deployment.environmentName ?? ''}: open it`} onClick={() => go(placeBuild('environment', deployment.environmentId))}
					/>
				</div>
				<LaneLink word="is built into" />
				<div className="remote-deploy-lane-col" data-col="build">
					{build ? (
						<LaneNode
							Icon={Package} name={build.status} isBusy={isOpen} tone={BUILD_STATE_BY_ID[build.status]?.tone}
							sub={isOpen ? buildWhoText(build) : timeShort(build.timeEnded || build.timeCreated)}
							title="The latest build: open it" onClick={() => go(placeBuild('build', build.buildId))}
						/>
					) : (
						<LaneNode Icon={Package} name="not built yet" sub="Build makes one" isEmpty title="Its builds" onClick={() => deploymentGo(store, go, deploymentId, 'build')} />
					)}
				</div>
				<LaneLink word="is placed at" />
				<div className="remote-deploy-lane-col" data-col="target">
					{placeList.map((place) => (
						<LaneNode
							key={`${place.targetId}:${place.path ?? ''}`} Icon={Globe} name={place.targetName} isBusy={place.status === 'placing'} tone={place.status === 'live' ? 'ok' : undefined}
							sub={`${urlShortText(place.urlShown)} · ${place.productId ? `as a part of ${place.target?.product?.name || 'a product'}` : store.audienceLabelGet(place.target?.view?.audience ?? deployment.access?.view?.audience)}${place.isOlder ? ' · an older build' : ''}`}
							title={`The target ${place.targetName} at ${place.urlShown}${place.productId ? `, which shows the product ${place.target?.product?.name ?? ''}` : ''}: open it`} onClick={() => go(placeBuild('target', place.targetId))}
						/>
					))}
					{placeList.length === 0 ? (
						<LaneNode
							Icon={Globe} name="placed nowhere" isEmpty sub={deployment.buildReady ? 'Place it at a target' : 'a build that was built is placed'}
							title={deployment.buildReady ? 'Place its latest build at a target' : 'Where it is placed'}
							onClick={() => (deployment.buildReady ? store.dialogOpen({ kind: 'place', deploymentId }) : deploymentGo(store, go, deploymentId, 'place'))}
						/>
					) : null}
				</div>
			</div>
		</div>
	);
});

// ------------------------------------------------------------------------ the lists

// the audience of a deployment, and for the people listed how many
function audienceText(store, deployment) {
	const view = deployment.access?.view ?? {};
	const count = (view.memberList?.length ?? 0) + (view.roleList?.length ?? 0);
	return `${store.audienceLabelGet(view.audience)}${view.audience === 'member' ? ` (${count})` : ''}`;
}

export const DeploymentTable = observer(function DeploymentTable({ store, go, tableId, rowList, emptyText }) {
	const columnList = [
		{ id: 'name', label: 'Deployment', width: 220, render: (one) => <CellTwoLine main={one.name} sub={one.note} /> },
		{ id: 'source', label: 'Workspace', width: 160, render: (one) => <CellText text={one.source?.workspaceName ?? ''} /> },
		{ id: 'environment', label: 'Environment', width: 160, render: (one) => <CellText text={one.environmentName ?? ''} /> },
		{ id: 'build', label: 'Latest build', width: 150, render: (one) => <BuildState build={one.buildLatest} /> },
		{ id: 'view', label: 'Who sees it', width: 190, render: (one) => <CellText text={audienceText(store, one)} /> },
		{ id: 'place', label: 'Placed at', width: 190, render: (one) => <CellText text={one.placeList?.length ? one.placeList.map((place) => place.targetName).join(', ') : 'nowhere'} isMuted={!one.placeList?.length} /> },
		{ id: 'time', label: 'Changed', width: 130, render: (one) => <CellNumber text={timeShort(one.timeUpdated)} /> },
	];
	return (
		<RemoteTable
			store={store} tableId={tableId} columnList={columnList} rowList={rowList} rowIdGet={(one) => one.deploymentId} emptyText={emptyText}
			onRowClick={(one) => go(placeBuild('deployment', one.deploymentId))}
			onRowMenu={(one, point) => store.menuOpen({ kind: 'deployment', id: one.deploymentId, point })}
		/>
	);
});

export const PlaceDeploymentList = observer(function PlaceDeploymentList({ store, go }) {
	return (
		<div className="doc-console-place">
			<PlaceHead title="Deployments" says="One workspace of the vault under one environment, with who sees it and which portals it shows. It is built, and what was built is placed at targets.">
				<AddButton label="New deployment" title="Pick a workspace of the vault and an environment" onClick={() => store.dialogOpen({ kind: 'deploymentNew' })} />
			</PlaceHead>
			<DeploymentTable store={store} go={go} tableId="deployment" rowList={store.deploymentList} emptyText="No deployment yet. Make one from a workspace of the vault." />
		</div>
	);
});

export const PlaceEnvironmentList = observer(function PlaceEnvironmentList({ store, go }) {
	const columnList = [
		{ id: 'name', label: 'Environment', width: 240, render: (one) => <CellTwoLine main={one.name} sub={one.note} /> },
		{ id: 'library', label: 'Libraries', width: 360, render: (one) => <CellText text={libraryListText(one.libraryList)} isMuted={one.libraryList.length === 0} /> },
		{ id: 'deployment', label: 'Deployments', width: 110, align: 'right', render: (one) => <CellNumber text={String(one.deploymentCount)} title="the deployments naming it" /> },
		{ id: 'revision', label: 'Revision', width: 90, align: 'right', render: (one) => <CellNumber text={String(one.revision)} title="raised by every change of its libraries" /> },
		{ id: 'time', label: 'Changed', width: 130, render: (one) => <CellNumber text={timeShort(one.timeUpdated)} /> },
	];
	return (
		<div className="doc-console-place">
			<PlaceHead title="Environments" says="A choice of libraries of the code service: at most one of each type, each at one revision. A deployment is built under one. With no library it is the builder's own.">
				<AddButton label="New environment" title="A new environment, made at once and opened" onClick={() => void environmentNew(store, go)} />
			</PlaceHead>
			<RemoteTable
				store={store} tableId="environment" columnList={columnList} rowList={store.environmentList} rowIdGet={(one) => one.environmentId}
				emptyText="No environment yet. A deployment made without one gets one named Default."
				onRowClick={(one) => go(placeBuild('environment', one.environmentId))}
				onRowMenu={(one, point) => store.menuOpen({ kind: 'environment', id: one.environmentId, point })}
			/>
		</div>
	);
});

// the state of a target: ready, being removed, or what is at work on it
export function TargetState({ store, target }) {
	const busy = store.targetBusyReasonGet(target);
	if (target.status === 'removing') return <StatusBadge status="removing" title={busy} />;
	return busy ? <StatusBadge status="running" label="working" title={busy} /> : <StatusBadge status="ready" />;
}

export const PlaceTargetList = observer(function PlaceTargetList({ store, go }) {
	const columnList = [
		{ id: 'name', label: 'Target', width: 190, render: (one) => <CellTwoLine main={one.name} sub={one.note} /> },
		{ id: 'state', label: 'State', width: 100, render: (one) => <TargetState store={store} target={one} /> },
		{
			id: 'show', label: 'Shows', width: 170,
			// a target of a product shows that product, placed yet or not; another one the deployment placed
			render: (one) => (one.product
				? <CellTwoLine main={one.product.name} sub={one.release ? 'a product' : 'a product · not placed yet'} />
				: <CellText text={one.release?.deploymentName ?? 'nothing'} isMuted={!one.release} />),
		},
		{ id: 'view', label: 'Who sees it', width: 200, render: (one) => <CellText text={one.view ? store.viewLabelGet(one.view) : ''} /> },
		{ id: 'url', label: 'Generated address', width: 320, render: (one) => <AddressLink url={one.url} /> },
		{ id: 'address', label: 'Names given', width: 200, render: (one) => <CellText text={one.addressList.length ? one.addressList.map((address) => address.host).join(', ') : 'none'} isMuted={one.addressList.length === 0} /> },
		{ id: 'time', label: 'Since', width: 130, render: (one) => <CellNumber text={one.release ? timeShort(one.release.time) : ''} /> },
	];
	return (
		<div className="doc-console-place">
			<PlaceHead title="Targets" says="An address that shows one build at a time. A target takes the release of any deployment of the account, and a deployment is placed at any number of targets. A target of a product shows that product: every part of it, as one release.">
				<TargetNewButton store={store} go={go} />
			</PlaceHead>
			<RemoteTable
				store={store} tableId="target" columnList={columnList} rowList={store.targetList} rowIdGet={(one) => one.targetId}
				emptyText="No target yet. Make one: it gets an address of its own at once."
				onRowClick={(one) => go(placeBuild('target', one.targetId))}
				onRowMenu={(one, point) => store.menuOpen({ kind: 'target', id: one.targetId, point })}
			/>
		</div>
	);
});

// builds, the newest first: of every deployment (isDeploymentShown), or of one
export const BuildTable = observer(function BuildTable({ store, go, tableId, rowList, emptyText, isDeploymentShown = false }) {
	const columnList = [
		...(isDeploymentShown ? [{ id: 'deployment', label: 'Deployment', width: 190, render: (build) => <CellText text={build.deploymentName} /> }] : []),
		{ id: 'state', label: 'State', width: 120, render: (build) => <BuildState build={build} /> },
		{ id: 'time', label: 'Asked', width: 140, render: (build) => <CellNumber text={timeShort(build.timeCreated)} title={build.timeEnded ? `ended ${timeShort(build.timeEnded)}` : 'not ended yet'} /> },
		{ id: 'version', label: 'Versions', width: 190, render: (build) => <CellText text={build.source?.mountList ? buildVersionText(build.source, { isShort: true }) : ''} title={build.source?.mountList ? buildVersionText(build.source) : undefined} /> },
		{ id: 'builder', label: 'Builder', width: 220, render: (build) => <CellText text={buildWhoText(build)} isMuted={buildIsOpen(build)} title={build.message || undefined} /> },
		{ id: 'size', label: 'Size', width: 100, align: 'right', render: (build) => <CellNumber text={build.result ? sizeText(build.result.size) : ''} title={build.result ? `${countText(build.result.fileCount, 'file', 'files')}, ${sizeText(build.result.zipSize)} zipped` : undefined} /> },
		{ id: 'release', label: 'Placed', width: 110, render: (build) => <CellText text={build.releaseCount ? `${build.releaseCount} ${build.releaseCount === 1 ? 'time' : 'times'}` : ''} isMuted title="how many releases placed this build" /> },
		{ id: 'note', label: 'What it says', width: 320, render: (build) => <CellText text={build.message || (build.noteList?.length ? countText(build.noteList.length, 'note', 'notes') : '')} isMuted={!build.message} /> },
	];
	return (
		<RemoteTable
			store={store} tableId={tableId} columnList={columnList} rowList={rowList} rowIdGet={(build) => build.buildId} emptyText={emptyText}
			onRowClick={(build) => go(placeBuild('build', build.buildId))}
			onRowMenu={(build, point) => store.menuOpen({ kind: 'build', id: build.buildId, point })}
		/>
	);
});

export const PlaceBuildList = observer(function PlaceBuildList({ store, go }) {
	const rowList = [...store.buildList].sort((a, b) => (a.timeCreated < b.timeCreated ? 1 : -1));
	return (
		<div className="doc-console-place">
			<PlaceHead title="Builds" says="The latest builds of every deployment, the newest first. A build is what one deployment was at one moment, built: frozen, and never changed after. Every build of a deployment is listed at the deployment." />
			<BuildTable store={store} go={go} tableId="build" rowList={rowList} isDeploymentShown emptyText="Nothing was built yet. Build, at a deployment, makes one." />
		</div>
	);
});
