import { observer } from 'mobx-react-lite';
import { Globe, Plus, Server, Target, X } from 'lucide-react';
import { AddButton, PlaceHead, SectionHead, timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellTwoLine } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import { ADDRESS_TONE_BY_ID, DOMAIN_TONE_BY_ID, countText, endpointGroupListBuild, placeBuild } from './deploy-format.js';
import { AddressLink, RowMenuButton, ToneBadge } from './DeployPiece.jsx';

// The control panel of addresses: every address the backend generated, of its own sites and apis
// and of the targets of the account, each with the names of a domain given to it, and the domains
// those names lie below. Three parts, one under the other in a box that scrolls:
//
//   Domains                          attached once by whoever runs the backend, for every account
//   Addresses of the backend itself  the sites of its portals and the apis of its services
//   Addresses of your targets        what people open
//
// A name is given where the thing it names stands (Give an address…), and taken off where it stands.

// the names given to one thing, each a link with the button that takes it off
function NameList({ store, addressList, removeReason, ofLabel }) {
	if (addressList.length === 0) return <span className="doc-console-cell-sub">no name given</span>;
	return (
		<span className="remote-deploy-name-cell">
			{addressList.map((address) => (
				<span key={address.addressId} className="remote-deploy-name">
					<AddressLink url={address.url} isShort />
					{address.status && address.status !== 'live' ? <ToneBadge status={address.status} toneById={ADDRESS_TONE_BY_ID} title={address.message} /> : null}
					<button
						type="button" className="doc-console-row-menu remote-deploy-copy" disabled={Boolean(removeReason)} title={removeReason || `Take the address ${address.host} off ${ofLabel}`} aria-label={`Remove ${address.host}`}
						onClick={() => store.dialogOpen({ kind: 'remove', thing: 'address', address, label: address.host, says: `${ofLabel} is no longer reached at ${address.host}. Its generated address stays.` })}
					>
						<X size={12} aria-hidden="true" />
					</button>
				</span>
			))}
		</span>
	);
}

// one generated address of the panel: what it is of, the address, the names given to it, and the
// button that gives it one more
function AddressRow({ main, url, names, giveReason, giveTitle, onGive }) {
	return (
		<div className="doc-console-list-row remote-deploy-address-row">
			{main}
			<span className="remote-deploy-address-cell"><AddressLink url={url} /></span>
			{names}
			<span className="doc-console-list-act">
				<button type="button" className="doc-button" disabled={Boolean(giveReason)} title={giveReason || giveTitle} onClick={onGive}>
					<Plus size={12} aria-hidden="true" /><span>Give an address…</span>
				</button>
			</span>
		</div>
	);
}

export const PlaceAddress = observer(function PlaceAddress({ store, go }) {
	const domainOff = store.domainReasonGet();
	const systemReason = store.systemReasonGet();
	const noDomain = store.domainNameList.length === 0 ? 'No domain is attached: a name is given below an attached domain' : '';
	const groupList = endpointGroupListBuild(store.endpointList);
	const generatedCount = store.endpointList.length + store.targetList.length;
	return (
		<div className="doc-console-place">
			<PlaceHead
				title="Addresses"
				says={`Every address the backend makes is a generated one: ${countText(generatedCount, 'is', 'are')} listed here, of the backend itself and of your targets. An address gives one of them a name of a domain instead.`}
			/>
			{domainOff ? (
				<div className="doc-auth-reason">
					This backend attaches no domains yet: nothing lets it. Every address is a generated one, and they work as ever. The generated addresses are listed below, and names are given once whoever runs the backend lets it attach a domain.
				</div>
			) : null}
			<div className="remote-deploy-pane">
				<SectionHead title="Domains" Icon={Globe} says="names the people who run the backend own. Attaching one makes every name below it usable, for every account">
					<span className="remote-deploy-act">
						<AddButton label="Attach a domain…" isDisabled={Boolean(domainOff || systemReason)} title={domainOff || systemReason || 'A domain known to the platform the backend runs on'} onClick={() => store.dialogOpen({ kind: 'domainAttach' })} />
					</span>
				</SectionHead>
				<div className="doc-console-list remote-deploy-tight">
					{store.domainList.length === 0 ? <div className="doc-console-list-empty">{domainOff ? 'No domain: this backend attaches none.' : 'No domain is attached yet.'}</div> : null}
					{store.domainList.map((domain) => {
						const held = domain.addressCount ? `${countText(domain.addressCount, 'address lies', 'addresses lie')} below it: remove them first` : '';
						const busy = domain.status === 'attaching' || domain.status === 'detaching' ? `It is ${domain.status}` : '';
						return (
							<div key={domain.domainId} className="doc-console-list-row">
								<CellTwoLine main={domain.name} sub={`${countText(domain.addressCount ?? 0, 'address', 'addresses')} below it · attached ${timeShort(domain.timeCreated)}${domain.message ? ` · ${domain.message}` : ''}`} />
								<ToneBadge status={domain.status} toneById={DOMAIN_TONE_BY_ID} title={domain.message} />
								<span className="doc-console-list-act">
									<RowMenuButton title={`More of ${domain.name}`} onOpen={(point) => store.menuOpen({ kind: 'domain', id: domain.domainId, point, detachReason: systemReason || busy || held })} />
								</span>
							</div>
						);
					})}
				</div>

				<SectionHead title="Addresses of the backend itself" Icon={Server} says="the sites of its portals and the apis of its services. A name given here changes where every account finds the backend" />
				{store.endpointList.length === 0 ? <div className="doc-console-list remote-deploy-tight"><div className="doc-console-list-empty">The backend lists no address of its own.</div></div> : null}
				{groupList.map((group) => (
					<div key={group.id} className="remote-deploy-group">
						<div className="remote-deploy-group-title">{group.label}</div>
						<div className="doc-console-list remote-deploy-tight">
							{group.endpointList.map((endpoint) => (
								<AddressRow
									key={endpoint.endpointId}
									main={<CellTwoLine main={endpoint.label} sub={endpoint.kind === 'api' ? 'an api' : endpoint.kind === 'site' ? 'a site' : endpoint.kind} />}
									url={endpoint.url}
									names={<NameList store={store} addressList={endpoint.addressList ?? []} removeReason={systemReason} ofLabel={endpoint.label} />}
									giveReason={domainOff || systemReason || noDomain} giveTitle={`Give ${endpoint.label} a name below an attached domain: placed by an action`}
									onGive={() => store.dialogOpen({ kind: 'addressAdd', endpoint: { kind: 'system', endpointId: endpoint.endpointId }, label: endpoint.label })}
								/>
							))}
						</div>
					</div>
				))}

				<SectionHead title="Addresses of your targets" Icon={Target} says="what people open. A name given here is the account's own, and holds within seconds" />
				<div className="doc-console-list remote-deploy-tight">
					{store.targetList.length === 0 ? <div className="doc-console-list-empty">No target yet. A target gets a generated address when it is made.</div> : null}
					{store.targetList.map((target) => {
						const busy = store.targetBusyReasonGet(target);
						return (
							<AddressRow
								key={target.targetId}
								main={(
									<button type="button" className="doc-console-list-main" title="Open this target" onClick={() => go(placeBuild('target', target.targetId))}>
										<span className="doc-console-cell-main">{target.name}</span>
										<span className="doc-console-cell-sub">{target.release ? `shows ${target.release.deploymentName} · ${store.audienceLabelGet(target.view?.audience)}` : 'shows nothing'}</span>
									</button>
								)}
								url={target.url}
								names={<NameList store={store} addressList={target.addressList ?? []} removeReason={busy} ofLabel={target.name} />}
								giveReason={domainOff || busy || noDomain} giveTitle={`Give ${target.name} a name below an attached domain: it holds within seconds`}
								onGive={() => store.dialogOpen({ kind: 'addressAdd', endpoint: { kind: 'target', targetId: target.targetId }, label: target.name })}
							/>
						);
					})}
				</div>
			</div>
		</div>
	);
});
