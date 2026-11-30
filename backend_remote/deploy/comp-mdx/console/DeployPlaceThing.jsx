import { useEffect } from 'react';
import { observer } from 'mobx-react-lite';
import { ChevronDown, DoorOpen, Globe, LayoutTemplate, Library, Rocket, Send, Undo2, X } from 'lucide-react';
import { timeTextDisplay } from '@wwf971/react-doc';
import { menuPointOf } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { AddButton, LinkButton, PlaceHead, SectionHead, timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellNumber, CellText, CellTwoLine, Fact, FactGrid, RemoteTable } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import { ADDRESS_TONE_BY_ID, RELEASE_TONE_BY_ID, countText, gateAddressGet, gateIntentLabelGet, librarySlotListBuild, placeBuild, sizeText } from './deploy-format.js';
import { AddressLink, RowMenuButton, ToneBadge } from './DeployPiece.jsx';
import { DeploymentTable, TargetState, deploymentGo, productGo } from './DeployPlaceTop.jsx';

// The places of an environment and of a target. An environment is a choice of libraries: one slot
// per library type, each picking from what the code service exposes. A target is an address that
// shows one build at a time: what it shows now, the names given to it, what it showed before. A
// target made for a product shows that product (every part of it, placed as one release): it
// says its product, who sees it (who holds the role), and the addresses of its ways in.

// ------------------------------------------------------------------------ an environment

export const PlaceEnvironment = observer(function PlaceEnvironment({ store, go, environmentId }) {
	const environment = store.environmentGet(environmentId);
	// what the code service exposes is asked again whenever the place opens
	useEffect(() => { void store.sourceRead(); }, [store, environmentId]);
	if (!environment) return null;
	const source = store.sourceGet();
	const code = source.code;
	const slotList = librarySlotListBuild(environment, code?.libraryList);
	// why no library is chosen now, in words ('' : one is)
	const pickReason = !code ? (source.state === 'error' ? `The code service could not be asked: ${source.message}` : 'Asking the code service what it exposes')
		: code.isReached ? '' : `The code service was not reached: ${code.message || 'no reason was given'}`;
	const deploymentList = store.deploymentListOfEnvironment(environmentId);
	const offerList = environment.offer?.templateList ?? [];
	// the templates of the account that are not offered this environment yet
	const templateOpenList = (source.vault?.templateList ?? []).filter((template) => template.kind === 'workspace' && !offerList.some((one) => one.templateId === template.templateId));
	const offerReason = !source.vault ? 'Asking the vault service for the templates of the account'
		: !source.vault.isReached ? `The vault service was not reached: ${source.vault.message || 'no reason was given'}`
			: templateOpenList.length === 0 ? (offerList.length ? 'Every template of a workspace the account holds is listed' : 'The account holds no template of a workspace: make one in the vault console') : '';
	return (
		<div className="doc-console-place">
			<PlaceHead title={environment.name} says={environment.note}>
				<RowMenuButton title="More of this environment" onOpen={(point) => store.menuOpen({ kind: 'environment', id: environmentId, point, isOpenLeftOut: true })} />
			</PlaceHead>
			<FactGrid>
				<Fact label="Libraries">{environment.libraryList.length ? environment.libraryList.length : "the builder's own"}</Fact>
				<Fact label="Revision" title="raised by every change of its libraries">{environment.revision}</Fact>
				<Fact label="Deployments" title="the deployments naming it">{environment.deploymentCount}</Fact>
				<Fact label="Offered to" title="the templates whose instances, in whatever account, are built under it">{offerList.length ? countText(offerList.length, 'template', 'templates') : 'no template'}</Fact>
				<Fact label="Changed">{timeTextDisplay(environment.timeUpdated)}</Fact>
				<Fact label="Made">{timeTextDisplay(environment.timeCreated)}</Fact>
			</FactGrid>
			<SectionHead title="Libraries" Icon={Library} says="at most one of each type, each at one revision. With none it is the builder's own: the main project and the packages it brings" />
			{pickReason && code ? <div className="doc-note" data-error>{pickReason}. A library is chosen once it is reached.</div> : null}
			<div className="doc-console-list remote-deploy-slot-list">
				{slotList.length === 0 ? (
					<div className="doc-console-list-empty">
						{code?.isReached ? 'The code service exposes no library to this account. Expose one in the code console, and it can be chosen here.' : pickReason || 'No library.'}
					</div>
				) : null}
				{slotList.map((slot) => <LibrarySlot key={slot.libraryType} store={store} environment={environment} slot={slot} pickReason={pickReason} />)}
			</div>
			<SectionHead title="Offered to the instances of" Icon={LayoutTemplate} says="a workspace another account made of one of these templates is built under this environment, with its libraries: they must be shared">
				<span className="remote-deploy-act">
					<button
						type="button" className="doc-button" disabled={Boolean(offerReason)} title={offerReason || 'A template of the account: its instances are built under this environment'}
						onClick={(event) => store.menuOpen({ kind: 'offerAdd', id: environmentId, point: menuPointOf(event.currentTarget) })}
					>
						<span>Add a template</span><ChevronDown size={12} aria-hidden="true" />
					</button>
				</span>
			</SectionHead>
			<div className="doc-console-list remote-deploy-tight remote-deploy-natural">
				{offerList.length === 0 ? <div className="doc-console-list-empty">Offered to no template: only deployments of this account are built under it.</div> : null}
				{offerList.map((one) => (
					<div key={one.templateId} className="doc-console-list-row">
						<CellTwoLine main={one.name || one.templateId} sub="a template of the vault service" />
						<span className="doc-console-list-act">
							<button
								type="button" className="doc-console-row-menu" title={`Offer it to the instances of ${one.name || 'this template'} no longer`} aria-label={`Take ${one.name || one.templateId} out`}
								onClick={() => void store.environmentOfferSet(environment, offerList.filter((other) => other.templateId !== one.templateId).map((other) => other.templateId))}
							><X size={14} aria-hidden="true" /></button>
						</span>
					</div>
				))}
			</div>
			<SectionHead title="Deployments naming it" Icon={Rocket} says="built under it from their next build on" />
			<DeploymentTable store={store} go={go} tableId="environmentDeployment" rowList={deploymentList} emptyText="No deployment names this environment." />
		</div>
	);
});

// one slot of an environment: the library of one type it takes, or none; chosen from a menu of
// the libraries of that type the code service exposes
function LibrarySlot({ store, environment, slot, pickReason }) {
	const { chosen } = slot;
	const state = !chosen ? 'none: the builder decides'
		: `revision ${chosen.revision} · ${countText(chosen.entryCount ?? 0, 'entry', 'entries')}${slot.isGone ? ' · no longer exposed' : slot.revisionLatest ? ` · revision ${slot.revisionLatest} exists` : ''}`;
	const reason = pickReason || (slot.choiceList.length === 0 && !chosen ? 'The code service exposes no library of this type' : '');
	return (
		<div className="doc-console-list-row" data-muted={chosen ? undefined : ''}>
			<span className="remote-deploy-slot-type">{slot.label}</span>
			<CellTwoLine main={chosen ? chosen.libraryName : 'no library'} sub={state} />
			<span className="doc-console-list-act">
				<button
					type="button" className="doc-button" disabled={Boolean(reason)} title={reason || `Choose the library of ${slot.label.toLowerCase()} this environment takes, or none`}
					onClick={(event) => store.menuOpen({ kind: 'librarySlot', id: environment.environmentId, libraryType: slot.libraryType, point: menuPointOf(event.currentTarget) })}
				>
					<span>Choose</span><ChevronDown size={12} aria-hidden="true" />
				</button>
			</span>
		</div>
	);
}

// ------------------------------------------------------------------------------ a target

export const PlaceTarget = observer(function PlaceTarget({ store, go, targetId }) {
	const target = store.targetGet(targetId);
	if (!target) return null;
	const { release } = target;
	// a target of the type product: the product it was made for, which says what it shows and who sees it
	const product = target.product ? store.productGet(target.product.productId) : undefined;
	const isProduct = Boolean(target.product);
	const busy = store.targetBusyReasonGet(target);
	const releaseRead = store.releaseListOfTarget(targetId);
	const typeLabel = (store.service.data?.targetTypeList ?? []).find((type) => type.id === target.targetType)?.label ?? target.targetType;
	const addReason = busy || store.domainReasonGet() || (store.domainNameList.length === 0 ? 'No domain is attached: a name is given below an attached domain' : '');
	const columnList = [
		{ id: 'state', label: 'State', width: 110, render: (one) => <ToneBadge status={one.status} toneById={RELEASE_TONE_BY_ID} title={one.message} /> },
		{
			id: 'deployment', label: isProduct ? 'What was placed' : 'Deployment', width: 240,
			// a release of a product: the product, and its parts as they were placed
			render: (one) => (one.productId
				? <CellText text={`${one.productName} · ${(one.partList ?? []).map((part) => `/${part.path} ${part.deploymentName}`).join(', ')}`} />
				: <CellText text={one.deploymentName} />),
		},
		{ id: 'time', label: 'Placed', width: 140, render: (one) => <CellNumber text={timeShort(one.timeCreated)} /> },
		{ id: 'file', label: 'Files', width: 80, align: 'right', render: (one) => <CellNumber text={one.fileCount ? String(one.fileCount) : ''} /> },
		{ id: 'size', label: 'Size', width: 100, align: 'right', render: (one) => <CellNumber text={one.size ? sizeText(one.size) : ''} /> },
		{ id: 'message', label: 'What it says', width: 320, render: (one) => <CellText text={one.message || (one.releaseId === release?.releaseId ? 'what it shows now' : '')} isMuted={!one.message} /> },
	];
	return (
		<div className="doc-console-place">
			<PlaceHead title={target.name} says={target.note}>
				<TargetState store={store} target={target} />
				{isProduct ? (
					<button
						type="button" className="doc-button" data-primary disabled={Boolean(store.productPlaceReasonGet(product, target))}
						title={store.productPlaceReasonGet(product, target) || `Place every part of ${target.product.name} here, each at its latest build that was built, as one release`}
						onClick={() => void store.releaseProductCreate(target)}
					>
						<Send size={12} aria-hidden="true" /><span>Place</span>
					</button>
				) : null}
				<button
					type="button" className="doc-button" disabled={Boolean(busy) || !release} title={busy || (release ? 'Take what it shows off it: it answers "nothing is here" within seconds, and the build stays' : 'It shows nothing')}
					onClick={() => void store.releaseWithdraw(target)}
				>
					<Undo2 size={12} aria-hidden="true" /><span>Withdraw</span>
				</button>
				<RowMenuButton title="More of this target" onOpen={(point) => store.menuOpen({ kind: 'target', id: targetId, point, isOpenLeftOut: true })} />
			</PlaceHead>
			{/* the address is what a target is: on a line of its own, whole, never cut to the width of a fact */}
			<div className="remote-deploy-address-line" title="its generated address: it never changes">
				<span className="doc-note">Address</span>
				<AddressLink url={target.url} />
			</div>
			<FactGrid>
				{isProduct ? (
					<>
						<Fact label="Shows" title="the product it was made for: it shows that one only">
							<LinkButton title="Open this product" onClick={() => productGo(store, go, target.product.productId)}>{target.product.name}</LinkButton>{release ? '' : ' · not placed yet'}
						</Fact>
						<Fact label="Entry part" title="the part at /, at the build that was placed">
							{release ? <LinkButton title="Open the build of the entry part it shows" onClick={() => go(placeBuild('build', release.buildId))}>{release.deploymentName} · placed {timeShort(release.time)}</LinkButton> : '—'}
						</Fact>
						<Fact label="Who sees it" title="who holds the role of the product: it is set there">
							<LinkButton title="Set at the product: its permission" onClick={() => productGo(store, go, target.product.productId)}>{store.viewLabelGet(target.view)}</LinkButton>
						</Fact>
					</>
				) : (
					<>
						<Fact label="Shows">
							{release ? <LinkButton title="Open this deployment" onClick={() => deploymentGo(store, go, release.deploymentId, 'place')}>{release.deploymentName}</LinkButton> : 'nothing'}
						</Fact>
						<Fact label="Build">
							{release ? <LinkButton title="Open the build it shows" onClick={() => go(placeBuild('build', release.buildId))}>placed {timeShort(release.time)}</LinkButton> : '—'}
						</Fact>
						<Fact label="Who sees it" title="that of the deployment placed: it is set there">
							{target.view && release ? <LinkButton title="Set at the deployment" onClick={() => deploymentGo(store, go, release.deploymentId, 'access')}>{store.audienceLabelGet(target.view.audience)}</LinkButton> : '—'}
						</Fact>
					</>
				)}
				<Fact label="Type" title="who edits at a target of this type: nobody">{typeLabel}</Fact>
				<Fact label="Made">{timeTextDisplay(target.timeCreated)}</Fact>
			</FactGrid>
			<SectionHead title="Names given" Icon={Globe} says="names of a domain it is opened by, beside its generated address">
				<span className="remote-deploy-act">
					<AddButton label="Give an address…" isDisabled={Boolean(addReason)} title={addReason || 'A name below an attached domain: it holds within seconds'} onClick={() => store.dialogOpen({ kind: 'addressAdd', endpoint: { kind: 'target', targetId }, label: target.name })} />
				</span>
			</SectionHead>
			<div className="doc-console-list remote-deploy-tight remote-deploy-name-list">
				{target.addressList.length === 0 ? <div className="doc-console-list-empty">No name of a domain. It is opened at its generated address.</div> : null}
				{target.addressList.map((address) => (
					<div key={address.addressId} className="doc-console-list-row">
						<span className="remote-deploy-grow"><AddressLink url={address.url} /></span>
						<ToneBadge status={address.status} toneById={ADDRESS_TONE_BY_ID} />
						<span className="doc-console-list-act">
							<button type="button" className="doc-console-row-menu" title={`Take the address ${address.host} off this target`} aria-label={`Remove ${address.host}`} onClick={() => store.dialogOpen({ kind: 'remove', thing: 'address', address, label: address.host, says: `${target.name} is no longer opened at ${address.host}. Its generated address stays.` })}>
								<X size={14} aria-hidden="true" />
							</button>
						</span>
					</div>
				))}
			</div>
			{isProduct ? <GateAddressList store={store} go={go} target={target} product={product} /> : null}
			<SectionHead title="Releases" says={isProduct ? 'what it showed, the latest first: each the product as it was placed, every part at its build' : 'what it showed, the latest first. Placing an older build again is the way back'} />
			<RemoteTable
				store={store} tableId="targetRelease" columnList={columnList} rowList={releaseRead.releaseList} rowIdGet={(one) => one.releaseId}
				emptyText={releaseRead.state === 'loading' && releaseRead.releaseList.length === 0 ? 'Reading its releases' : isProduct ? 'Nothing was placed here yet. Place puts the product here: every part, as one release.' : 'Nothing was placed here yet. Place at…, at a deployment, puts a build here.'}
				onRowClick={(one) => go(placeBuild('build', one.buildId))}
				onRowMenu={(one, point) => store.menuOpen({ kind: 'release', id: one.releaseId, release: one, point })}
			/>
		</div>
	);
});

// the ways in of the product a target shows, each at its address here: the word of the way in
// below the address of the target (a name given to it, when it has one). They are changed at the product
const GateAddressList = observer(function GateAddressList({ store, go, target, product }) {
	const gateList = product?.gateList ?? [];
	const base = (target.addressList ?? []).find((one) => one.status === 'live')?.url ?? target.url;
	return (
		<>
			<SectionHead title="Ways in" Icon={DoorOpen} says="the pages a person signs in or registers at, each at its word below this address. A visitor who is not let in yet is sent to the default one">
				<span className="remote-deploy-act">
					<LinkButton title="The ways in are those of the product: changed there" onClick={() => productGo(store, go, target.product.productId, 'gate')}>Change at the product</LinkButton>
				</span>
			</SectionHead>
			<div className="doc-console-list remote-deploy-tight remote-deploy-name-list">
				{gateList.length === 0 ? <div className="doc-console-list-empty">The product has no way in of its own: a visitor is sent to the plain one, which signs in.</div> : null}
				{gateList.map((gate) => (
					<div key={gate.key} className="doc-console-list-row">
						<span className="remote-deploy-grow"><AddressLink url={gateAddressGet(base, gate.key)} /></span>
						<span className="doc-console-cell-sub">{gateIntentLabelGet(gate.intent)}{gate.policy ? ` · under the policy ${gate.policy}` : ''}{gate.isDefault ? ' · the default' : ''}</span>
					</div>
				))}
			</div>
		</>
	);
});
