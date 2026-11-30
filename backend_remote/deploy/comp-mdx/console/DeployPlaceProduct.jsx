import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { ChevronDown, CircleArrowUp, RefreshCw, TriangleAlert } from 'lucide-react';
import { SegmentedControl } from '@wwf971/react-comp-misc';
import { timeTextDisplay } from '@wwf971/react-doc';
import { menuPointOf } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { AddButton, LinkButton, PlaceHead, SectionHead, timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellNumber, CellText, CellTwoLine, Fact, FactGrid, RemoteTable, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import {
	PRODUCT_PROBLEM_BY_KIND, UPGRADE_STATE_BY_ID, countText, entryLabelGet, gateAddressGet, gateIntentLabelGet, partPathText, placeBuild, policyModeLabelGet,
	policyText, productLaneListBuild, productNewerListBuild, productNewerText, productUpgradeReasonGet, productVersionListBuild, versionListText,
} from './deploy-format.js';
import { AddressLink, BuildState, RowMenuButton } from './DeployPiece.jsx';
import { TargetState, deploymentGo, productNew, productPartVersionText } from './DeployPlaceTop.jsx';
import { ProductFlow, ProductPlaceButton } from './DeployProductFlow.jsx';

// The places of the products (../../../product/doc/README.md): the list of them, and one product.
// One product is drawn first as it holds together (who is let in, what it shows, where it is
// placed), then said in facts, then, one view at a time in a box of one height: its ways in (the
// pages a person signs in or registers at, each with its address at every target), its parts
// (the deployments it shows, each at a path), the targets made for it, and what its check says.
// Nothing is typed in the place: what changes a product opens from the thing it changes (a
// dialog, or a menu a thing is picked from). A product is at the versions its targets show, part
// by part; when a doc page of a part has a newer one, Upgrade builds every part at the latest
// versions and places it where it was shown, and the place says how that goes.

const VIEW_LIST = [
	{ value: 'gate', label: 'Ways in' },
	{ value: 'part', label: 'Parts' },
	{ value: 'target', label: 'Targets' },
	{ value: 'check', label: 'Check' },
];

// ----------------------------------------------------------------------------- the list

export const PlaceProductList = observer(function PlaceProductList({ store, go }) {
	const changeReason = store.productChangeReasonGet();
	const columnList = [
		{ id: 'name', label: 'Product', width: 240, render: (one) => <CellTwoLine main={one.name} sub={one.says || one.note} /> },
		{ id: 'role', label: 'Permission', width: 170, render: (one) => <CellText text={one.permission?.role || 'no role: only its owner'} isMuted={!one.permission?.role} title="the role an account holds to be let in" /> },
		{ id: 'part', label: 'Parts', width: 220, render: (one) => <CellText text={one.partList.length ? one.partList.map((part) => `${partPathText(part.path)} ${part.deploymentName}`).join(', ') : 'none yet'} isMuted={!one.partList.length} /> },
		{ id: 'gate', label: 'Ways in', width: 170, render: (one) => <CellText text={one.gateList.length ? one.gateList.map((gate) => `/${gate.key}`).join(', ') : 'the plain one'} isMuted={!one.gateList.length} /> },
		{ id: 'place', label: 'Placed at', width: 200, render: (one) => <CellText text={one.placeList.length ? one.placeList.map((place) => place.targetName).join(', ') : one.targetCount ? 'not placed yet' : 'no target yet'} isMuted={!one.placeList.length} /> },
		{ id: 'time', label: 'Changed', width: 130, render: (one) => <CellNumber text={timeShort(one.timeUpdated)} /> },
	];
	return (
		<div className="doc-console-place">
			<PlaceHead title="Products" says="Deployments of the account placed as one application for other people. Who holds its role is let in, a person registers and signs in at its own ways in, and the address opens its entry. A product is placed at targets made for it.">
				<AddButton label="New product" isDisabled={Boolean(changeReason)} title={changeReason || 'A new product, made at once and opened'} onClick={() => void productNew(store, go)} />
			</PlaceHead>
			<RemoteTable
				store={store} tableId="product" columnList={columnList} rowList={store.productList} rowIdGet={(one) => one.productId}
				emptyText="No product yet. Make one: it is made at once, and its place says what it lacks."
				onRowClick={(one) => go(placeBuild('product', one.productId))}
				onRowMenu={(one, point) => store.menuOpen({ kind: 'product', id: one.productId, point })}
			/>
		</div>
	);
});

// --------------------------------------------------------------------------- one product

export const PlaceProduct = observer(function PlaceProduct({ store, go, productId }) {
	const product = store.productGet(productId);
	// the latest versions of the doc pages of its parts are said by the checks of their deployments:
	// read when the place opens, so a version pushed since is seen
	const partKey = (product?.partList ?? []).map((part) => part.deploymentId).join(',');
	useEffect(() => { for (const deploymentId of partKey.split(',').filter(Boolean)) void store.checkRead(deploymentId); }, [store, partKey]);
	if (!product) return null;
	const lane = productLaneListBuild({ productList: [product], targetList: store.targetList, releaseList: store.releaseList })[0];
	const read = store.productCheckGet(productId);
	const check = read.check;
	const changeReason = store.productChangeReasonGet();
	const view = VIEW_LIST.some((one) => one.value === store.productView) ? store.productView : 'gate';
	const role = product.permission?.role ?? '';
	const partEntry = product.partList.find((part) => part.isEntry);
	const problemCount = check?.problemList?.length ?? 0;
	const countByView = { gate: product.gateList.length, part: product.partList.length, target: lane.targetList.length, check: problemCount || undefined };
	const dialog = (kind, more = {}) => store.dialogOpen({ kind, productId, ...more });
	// what a click on a node of the drawing does here: it opens what changes the thing
	const act = {
		role: () => dialog('productPermission'),
		gate: (gate) => dialog('productGate', { key: gate.key }),
		gateNone: () => store.productViewSet('gate'),
		part: (part) => deploymentGo(store, go, part.deploymentId),
		partNone: () => store.productViewSet('part'),
		target: (target) => go(placeBuild('target', target.targetId)),
		targetNone: () => store.productViewSet('target'),
	};
	const entryReason = changeReason || (partEntry ? '' : 'It has no entry part yet: the entry is a portal of the part at /');
	// the versions it is at, and the newer ones its doc pages have
	const checkReadList = product.partList.map((part) => store.checkGet(part.deploymentId));
	const isVersionRead = checkReadList.every((one) => Boolean(one.check));
	const newerList = productNewerListBuild(product, (deploymentId) => store.mountListOf(deploymentId).filter((mount) => mount.versionLast !== undefined));
	const newerText = productNewerText(newerList);
	const upgradeReason = changeReason || productUpgradeReasonGet(product, newerList, isVersionRead);
	const versionTextOf = (part) => productPartVersionText(store, product, part);
	const addMenu = (kind) => (event) => store.menuOpen({ kind, id: productId, point: menuPointOf(event.currentTarget) });
	return (
		<div className="doc-console-place">
			<PlaceHead title={product.name} says={product.says || product.note}>
				{lane.stopReason
					? <StatusBadge status="none" label="nothing to place yet" tone="plain" title={lane.stopReason} />
					: <StatusBadge status="ready" label={product.placeList.length ? 'placed' : 'ready to place'} tone="ok" title={product.placeList.length ? `It is placed at ${product.placeList.map((place) => place.targetName).join(', ')}` : 'Every part has a build that was built: Place puts it at a target'} />}
				<ProductPlaceButton store={store} lane={lane} isPrimary />
				<button
					type="button" className="doc-button" disabled={Boolean(upgradeReason)} onClick={() => void store.productUpgrade(product)}
					title={upgradeReason || `${newerText}. Every part that names versions is set to the latest ones and built, then placed at every target that showed it. What was made of a template is not upgraded`}
				>
					<CircleArrowUp size={12} aria-hidden="true" /><span>Upgrade</span>
				</button>
				<RowMenuButton title="More of this product" onOpen={(point) => store.menuOpen({ kind: 'product', id: productId, point, isOpenLeftOut: true })} />
			</PlaceHead>
			<div className="remote-deploy-lane remote-deploy-product-flow">
				<ProductFlow lane={lane} act={act} portalList={check?.portalList} versionTextOf={versionTextOf} />
			</div>
			<FactGrid>
				<Fact label="Permission" title="the role an account holds to be let in: its permission">
					<button type="button" className="doc-console-link remote-deploy-inline" disabled={Boolean(changeReason)} title={changeReason || 'Pick the role an account holds to be let in'} onClick={() => dialog('productPermission')}>
						<span>{role || 'no role: only its owner'}</span><ChevronDown size={12} aria-hidden="true" />
					</button>
				</Fact>
				<Fact label="Entry" title="the portal of the entry part the address opens once a person is let in">
					<button type="button" className="doc-console-link remote-deploy-inline" disabled={Boolean(entryReason)} title={entryReason || 'Pick the portal of the entry part its address opens'} onClick={() => dialog('productEntry')}>
						<span>{entryLabelGet(check?.portalList, product.entry?.portalId)}</span><ChevronDown size={12} aria-hidden="true" />
					</button>
				</Fact>
				<Fact label="Placed at" title="the targets made for it that show it">{product.placeList.length} of {countText(lane.targetList.length, 'target', 'targets')}</Fact>
				<Fact label="At version" title={productAtTitle(store, product)}>
					<ProductAt store={store} product={product} />
				</Fact>
				{newerList.length ? (
					<Fact label="Newer" title={newerList.map((one) => `${one.name}: version ${one.last}, the product is at ${one.at || 'none'} (the part at ${partPathText(one.path)})`).join('\n')}>
						<span className="remote-deploy-newer">{newerText.replace(/^Newer: /, '')}</span>
					</Fact>
				) : null}
				<Fact label="Changed">{timeTextDisplay(product.timeUpdated)}</Fact>
				<Fact label="Made">{timeTextDisplay(product.timeCreated)}</Fact>
			</FactGrid>
			<UpgradeState store={store} go={go} product={product} />
			<SectionHead>
				<SegmentedControl
					data={{ valueSelected: view, segList: VIEW_LIST.map((one) => (countByView[one.value] === undefined ? one : { ...one, label: `${one.label} ${countByView[one.value]}` })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') store.productViewSet(eventData.valueSelected); }}
				/>
				<span className="remote-deploy-act">
					{view === 'gate' ? (
						<button type="button" className="doc-button" disabled={Boolean(changeReason)} title={changeReason || 'A way in made at once, to sign in or to register: its words are changed after'} onClick={addMenu('productGateAdd')}>
							<span>Add a way in</span><ChevronDown size={12} aria-hidden="true" />
						</button>
					) : null}
					{view === 'part' ? (
						<button type="button" className="doc-button" disabled={Boolean(changeReason)} title={changeReason || 'A deployment of the account, put at a path of the product: the first one at /, the entry'} onClick={addMenu('productPartAdd')}>
							<span>Add a part</span><ChevronDown size={12} aria-hidden="true" />
						</button>
					) : null}
					{view === 'target' ? <AddButton label="New target" title="A target of this product, made at once with an address of its own" onClick={() => void store.targetProductCreate(product)} /> : null}
					{view === 'check' ? (
						<button type="button" className="doc-button" disabled={read.state === 'loading'} title={read.state === 'loading' ? 'It is being read' : 'Read its parts, its entry and the sign-up policies of the backend again'} onClick={() => void store.productCheckRead(productId)}>
							<RefreshCw size={12} aria-hidden="true" className={read.state === 'loading' ? 'doc-spin' : undefined} /><span>Check again</span>
						</button>
					) : null}
				</span>
			</SectionHead>
			{view === 'gate' ? <GateTable store={store} product={product} lane={lane} check={check} /> : null}
			{view === 'part' ? <PartTable store={store} go={go} product={product} check={check} /> : null}
			{view === 'target' ? <TargetTable store={store} go={go} product={product} lane={lane} /> : null}
			{view === 'check' ? <CheckView store={store} product={product} read={read} /> : null}
		</div>
	);
});

// ------------------------------------------------------------------------------ versions

// the versions a product is at, part by part: what its targets show, else (not placed yet) what its parts name
const ProductAt = observer(function ProductAt({ store, product }) {
	const versionList = productVersionListBuild(product);
	if (versionList.length === 0) return <span>no part yet</span>;
	const textOf = (one) => (one.isLive ? 'what its doc pages hold' : versionListText(one.versionByDocPageId, store.mountListOf(one.deploymentId)));
	const isPlaced = versionList.some((one) => one.isPlaced);
	const text = versionList.length === 1 ? textOf(versionList[0]) : versionList.map((one) => `${partPathText(one.path)} ${textOf(one)}`).join('; ');
	return <span>{text}{isPlaced ? '' : ' (not placed yet)'}</span>;
});

function productAtTitle(store, product) {
	const versionList = productVersionListBuild(product);
	return versionList.map((one) => `the part at ${partPathText(one.path)} (${one.deploymentName}): ${one.isLive ? 'builds what its doc pages hold now' : versionListText(one.versionByDocPageId, store.mountListOf(one.deploymentId))}${one.isPlaced ? ', as its targets show it' : ', as it names them: not placed yet'}`).join('\n');
}

// how the latest upgrade of a product went: building (with its builds), placed, or failed with why
const UpgradeState = observer(function UpgradeState({ store, go, product }) {
	const { upgrade } = product;
	if (!upgrade) return null;
	const state = UPGRADE_STATE_BY_ID[upgrade.status] ?? { tone: 'plain', label: upgrade.status, says: '' };
	const mountList = product.partList.flatMap((part) => store.mountListOf(part.deploymentId));
	const versionText = versionListText(upgrade.versionByDocPageId ?? {}, mountList, { isShort: true });
	const targetNameList = (upgrade.targetIdList ?? []).map((targetId) => store.targetGet(targetId)?.name).filter(Boolean);
	const says = upgrade.status === 'failed' ? upgrade.message
		: `${versionText ? `to ${versionText}` : 'to the latest versions'}${upgrade.status === 'placed' ? (targetNameList.length ? `, placed at ${targetNameList.join(', ')}` : ', placed nowhere: no target showed it') : ''}`;
	return (
		<SectionHead title="Upgrade" Icon={CircleArrowUp}>
			<StatusBadge status={upgrade.status} label={state.label} tone={state.tone} title={state.says} />
			<span className="doc-console-section-says remote-deploy-upgrade-says" title={says}>{says}</span>
			<span className="remote-deploy-act">
				{(upgrade.buildIdList ?? []).map((buildId) => {
					const build = store.buildGet(buildId).build;
					return (
						<LinkButton key={buildId} title="Open this build" onClick={() => go(placeBuild('build', buildId))}>
							{build ? `${build.deploymentName}: ${build.status}` : 'a build'}
						</LinkButton>
					);
				})}
				<span className="doc-console-cell-sub" title={`asked by ${store.whoGet(upgrade.actor)}`}>{timeShort(upgrade.timeEnded || upgrade.time)}</span>
			</span>
		</SectionHead>
	);
});

// ------------------------------------------------------------------------------ ways in

// the ways in of a product: the pages a person signs in or registers at. Each has an address of
// its own at every target of the product: the word of the way in below the address of the target
const GateTable = observer(function GateTable({ store, product, lane, check }) {
	const role = product.permission?.role ?? '';
	const policyByName = new Map((check?.policyList ?? []).map((policy) => [policy.name, policy]));
	// what is said of the policy a way in names: what it does, or why nobody is let in by it
	const policySub = (gate) => {
		const policy = policyByName.get(gate.policy);
		if (!check) return '';
		if (!policy) return 'the backend has no such policy: nobody registers here';
		if (role && !policy.isRoleGiven) return `it does not give the role ${role}: who registers is not let in`;
		return policyText(policy);
	};
	const isPolicyWrong = (gate) => Boolean(check && gate.policy) && (!policyByName.get(gate.policy) || (Boolean(role) && !policyByName.get(gate.policy).isRoleGiven));
	const columnList = [
		{
			id: 'key', label: 'Way in', width: 230,
			render: (gate) => <CellTwoLine main={<span className="remote-deploy-inline"><span>/{gate.key}</span>{gate.isDefault ? <span className="doc-console-cell-sub" title="where a visitor without a cookie is sent">the default</span> : null}</span>} sub={gate.title || 'says the name of the product'} title={gate.says || undefined} />,
		},
		{ id: 'intent', label: 'Opens with', width: 110, render: (gate) => <CellText text={gateIntentLabelGet(gate.intent)} title="what the form of the page opens with" /> },
		{
			id: 'policy', label: 'Registers under', width: 360,
			render: (gate) => (gate.policy
				? <span className="remote-deploy-inline">{isPolicyWrong(gate) ? <TriangleAlert size={14} aria-hidden="true" className="remote-deploy-warn" /> : null}<CellTwoLine main={gate.policy} sub={policySub(gate)} title={`the sign-up policy ${gate.policy}: ${policySub(gate)}`} /></span>
				: <CellText text="nobody registers here" isMuted title="it names no sign-up policy: it only signs in" />),
		},
		{
			id: 'address', label: 'Address', width: 380,
			render: (gate) => (lane.targetList.length
				? <span className="remote-deploy-inline">{lane.targetList.map(({ target, urlShown }) => <AddressLink key={target.targetId} url={gateAddressGet(urlShown, gate.key)} isShort={lane.targetList.length > 1} />)}</span>
				: <CellText text="no target yet" isMuted title="a way in has an address at every target of the product" />),
		},
	];
	return (
		<RemoteTable
			store={store} tableId="productGate" columnList={columnList} rowList={product.gateList} rowIdGet={(gate) => gate.key}
			emptyText="No way in of its own: a visitor is sent to the plain one, which signs in. Add one to give it its own words, or to have people register."
			onRowClick={(gate) => store.dialogOpen({ kind: 'productGate', productId: product.productId, key: gate.key })}
			onRowMenu={(gate, point) => store.menuOpen({ kind: 'productGate', id: product.productId, key: gate.key, point })}
		/>
	);
});

// -------------------------------------------------------------------------------- parts

// the parts of a product: the deployments it shows, each at a path of its address. A click enters
// the deployment (where it is built); its path is changed from its menu
const PartTable = observer(function PartTable({ store, go, product, check }) {
	const columnList = [
		{
			id: 'path', label: 'Path', width: 170,
			render: (part) => <span className="remote-deploy-inline"><span className="doc-console-cell-main">{partPathText(part.path)}</span>{part.isEntry ? <span className="doc-console-cell-sub" title="what the address of the product opens">the entry part</span> : null}</span>,
		},
		{ id: 'deployment', label: 'Deployment', width: 220, render: (part) => <CellText text={part.deploymentName || 'a deployment that is gone'} isMuted={!part.deploymentName} /> },
		{ id: 'build', label: 'Latest built', width: 130, render: (part) => <BuildState build={part.buildReady} /> },
		{ id: 'time', label: 'Built', width: 140, render: (part) => <CellNumber text={part.buildReady ? timeShort(part.buildReady.timeEnded || part.buildReady.timeCreated) : ''} title="what a release places: the latest build of its deployment that was built" /> },
		{
			id: 'opens', label: 'Opens', width: 300,
			render: (part) => (part.isEntry
				? <CellText text={entryLabelGet(check?.portalList, product.entry?.portalId)} title="the entry of the product: the portal its address opens. Picked at Entry, above" />
				: <CellText text="what its build opens" isMuted title="a part below the entry opens what its own build opens, at its path" />),
		},
	];
	return (
		<RemoteTable
			store={store} tableId="productPart" columnList={columnList} rowList={product.partList} rowIdGet={(part) => `/${part.path}`}
			emptyText="No part yet. Add a part: a deployment of the account. The first one is put at /, the entry."
			onRowClick={(part) => deploymentGo(store, go, part.deploymentId, 'build')}
			onRowMenu={(part, point) => store.menuOpen({ kind: 'productPart', id: product.productId, path: part.path, point })}
		/>
	);
});

// ------------------------------------------------------------------------------ targets

// the targets made for a product: each an address that shows it, placed there or not yet
const TargetTable = observer(function TargetTable({ store, go, product, lane }) {
	const columnList = [
		{ id: 'name', label: 'Target', width: 190, render: ({ target }) => <CellTwoLine main={target.name} sub={target.note} /> },
		{ id: 'state', label: 'State', width: 100, render: ({ target }) => <TargetState store={store} target={target} /> },
		{
			id: 'show', label: 'Shows', width: 190,
			render: ({ target, isShown, isOlder }) => <CellText text={isShown ? `${product.name}${isOlder ? ' · an older release' : ''}` : 'nothing yet'} isMuted={!isShown} title={isOlder ? 'A part was built again, added or taken out since: Place puts the product there as it is now' : undefined} />,
		},
		{ id: 'url', label: 'Generated address', width: 330, render: ({ target }) => <AddressLink url={target.url} /> },
		{
			id: 'address', label: 'Names given', width: 200,
			render: ({ target }) => (target.addressList.length
				? <span className="remote-deploy-inline">{target.addressList.map((address) => <AddressLink key={address.addressId} url={address.url} isShort />)}</span>
				: <CellText text="none" isMuted />),
		},
		{ id: 'time', label: 'Since', width: 130, render: ({ target }) => <CellNumber text={target.release ? timeShort(target.release.time) : ''} /> },
	];
	return (
		<RemoteTable
			store={store} tableId="productTarget" columnList={columnList} rowList={lane.targetList} rowIdGet={({ target }) => target.targetId}
			emptyText="No target yet. New target makes one for this product: an address of its own, which shows nothing until the product is placed."
			onRowClick={({ target }) => go(placeBuild('target', target.targetId))}
			onRowMenu={({ target }, point) => store.menuOpen({ kind: 'target', id: target.targetId, point })}
		/>
	);
});

// -------------------------------------------------------------------------------- check

// what the check of a product says: whether a release has something to open, what does not agree
// (each with the one thing to do), and the sign-up policies of the backend its ways in name
const CheckView = observer(function CheckView({ store, product, read }) {
	const check = read.check;
	if (!check) return read.state === 'error' ? <div className="doc-note" data-error>{read.message}</div> : <div className="doc-status">Reading what a release of it would open</div>;
	const role = product.permission?.role ?? '';
	const usedBy = (policy) => product.gateList.filter((gate) => gate.policy === policy.name).map((gate) => `/${gate.key}`);
	const columnList = [
		{ id: 'name', label: 'Sign-up policy', width: 180, render: (policy) => <CellText text={policy.name} /> },
		{ id: 'mode', label: 'Who registers', width: 220, render: (policy) => <CellText text={policyModeLabelGet(policy.mode)} title="said by whoever runs the backend, in its shared config: never who it lists" /> },
		{ id: 'way', label: 'In which ways', width: 160, render: (policy) => <CellText text={(policy.wayList ?? []).join(', ') || 'none'} isMuted={!policy.wayList?.length} /> },
		{ id: 'role', label: 'Gives the roles', width: 260, render: (policy) => <CellText text={(policy.roleList ?? []).join(', ') || 'none'} isMuted={!policy.roleList?.length} /> },
		{
			id: 'given', label: 'The role of the product', width: 190,
			render: (policy) => (role
				? <StatusBadge status={policy.isRoleGiven ? 'ready' : 'none'} label={policy.isRoleGiven ? 'given' : 'not given'} tone={policy.isRoleGiven ? 'ok' : 'plain'} title={policy.isRoleGiven ? `An account that takes this policy holds ${role}: it is let in` : `This policy does not give ${role}`} />
				: <CellText text="no role named" isMuted />),
		},
		{ id: 'gate', label: 'Named by', width: 160, render: (policy) => <CellText text={usedBy(policy).join(', ') || 'no way in'} isMuted={usedBy(policy).length === 0} title="the ways in of this product that register under it" /> },
	];
	return (
		<>
			{read.state === 'error' ? <div className="doc-note" data-error>It could not be read again: {read.message}</div> : null}
			<div className="doc-console-list remote-deploy-tight remote-deploy-problem">
				{check.problemList.length === 0 ? (
					<div className="doc-console-list-row">
						<StatusBadge status="ready" label="nothing to say" tone="ok" />
						<span className="doc-console-cell-sub">Every part has a build that was built, the role is given by the policy of its ways in, and its entry is a portal of the entry part.</span>
					</div>
				) : null}
				{check.problemList.map((problem, index) => {
					const kind = PRODUCT_PROBLEM_BY_KIND[problem.kind];
					return (
						<div key={index} className="doc-console-list-row" title={kind?.isStop ? 'It stops a release: nothing would open' : 'It stops nothing: it is said'}>
							<TriangleAlert size={14} aria-hidden="true" className={kind?.isStop ? 'remote-deploy-warn' : 'remote-deploy-info'} />
							<CellTwoLine main={problem.message} sub={kind?.todo ?? ''} title={problem.message} />
						</div>
					);
				})}
			</div>
			<SectionHead title="Sign-up policies of the backend" says="who may register under each, and the roles its accounts are given. A way in names one; the deployment says them, in one place" />
			<RemoteTable
				store={store} tableId="productPolicy" columnList={columnList} rowList={check.policyList} rowIdGet={(policy) => policy.name}
				emptyText="The backend says no named sign-up policy: nobody registers at a way in, and the role is given by an account admin."
			/>
		</>
	);
});
