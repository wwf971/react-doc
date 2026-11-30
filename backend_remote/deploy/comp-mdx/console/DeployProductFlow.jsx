import { observer } from 'mobx-react-lite';
import { DoorOpen, Globe, KeyRound, Rocket, Send, UserPlus } from 'lucide-react';
import { menuPointOf } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { entryLabelGet, gateIntentLabelGet, partPathText, urlShortText } from './deploy-format.js';
import { LaneLink, LaneNode } from './DeployPiece.jsx';

// How one product holds together, drawn (../../../product/doc/README.md): who is let in, what it
// shows, where it is placed. Three columns with a line between them, as the lane of a deployment:
//
//   the role an account holds        are let       its parts: a deployment      is placed      the targets made
//   its ways in, each by its word    in to         at each path, / the entry    at             for it
//
// The same drawing stands at the top of the console (one lane per product) and at the top of the
// place of a product. What a click on a node does is said by whoever draws it (act): the top
// goes to the thing, the place of the product opens what changes it.
//
//   lane   one entry of productLaneListBuild (deploy-format.js): { product, stopReason, targetList }
//   act    { role(), gate(gate), gateNone(), part(part), partNone(), target(target), targetNone() }
//   portalList   the portals of the entry part, when its check was read: the entry is said by its label
//   versionTextOf(part)  the versions the part is at, short ("guide v1 · notes v1"); '' : not said

export const ProductFlow = observer(function ProductFlow({ lane, act, portalList, versionTextOf }) {
	const { product, targetList } = lane;
	const role = product.permission?.role ?? '';
	const gateList = product.gateList ?? [];
	const partList = product.partList ?? [];
	return (
		<div className="remote-deploy-lane-flow">
			<div className="remote-deploy-lane-col" data-col="source">
				<LaneNode
					Icon={KeyRound} name={role || 'no role named'} isEmpty={!role} tone={role ? 'ok' : undefined}
					sub={role ? 'the role an account holds to be let in' : 'nobody but its owner is let in'}
					title={role ? `Its permission: an account that holds the role ${role} is let in` : 'Its permission: it names no role, so only the account that holds it is let in'}
					onClick={act.role}
				/>
				{gateList.map((gate) => (
					<LaneNode
						key={gate.key} Icon={gate.intent === 'signUp' ? UserPlus : DoorOpen} name={`/${gate.key}`}
						sub={`way in · ${gateIntentLabelGet(gate.intent).toLowerCase()}${gate.policy ? ` · under the policy ${gate.policy}` : ''}${gate.isDefault ? ' · the default' : ''}`}
						title={`The way in ${gate.key}${gate.title ? ` (${gate.title})` : ''}: a page a person ${gate.intent === 'signUp' ? 'registers' : 'signs in'} at${gate.policy ? `, under the sign-up policy ${gate.policy}` : ''}`}
						onClick={() => act.gate(gate)}
					/>
				))}
				{gateList.length === 0 ? (
					<LaneNode Icon={DoorOpen} name="the plain way in" sub="it signs in; no page of its own words" isEmpty title="It has no way in of its own: a visitor is sent to the plain one, which signs in" onClick={act.gateNone} />
				) : null}
			</div>
			<LaneLink word="are let in to" />
			<div className="remote-deploy-lane-col" data-col="part">
				{partList.map((part) => (
					<LaneNode
						key={part.path} Icon={Rocket} name={part.deploymentName || 'a deployment that is gone'} tone={part.buildReady ? 'ok' : part.deploymentName ? undefined : 'error'}
						// what the entry opens is said by its label where the portals of the part were read (the place of the product)
						sub={`at ${partPathText(part.path)}${versionTextOf?.(part) ? ` · ${versionTextOf(part)}` : ''}${part.isEntry ? ` · opens ${entryLabelGet(portalList, product.entry?.portalId)}` : ''}${part.buildReady ? '' : ' · not built yet'}`}
						title={`The part at ${partPathText(part.path)}: the deployment ${part.deploymentName}${part.buildReady ? `, built ${timeShort(part.buildReady.timeEnded || part.buildReady.timeCreated)}` : ', which has no build that was built'}${part.isEntry ? '. It is the entry part: what the address of the product opens' : ''}`}
						onClick={() => act.part(part)}
					/>
				))}
				{partList.length === 0 ? <LaneNode Icon={Rocket} name="no part yet" sub="a deployment at / is its entry" isEmpty title="Its parts: the deployments it shows, each at a path of its address" onClick={act.partNone} /> : null}
			</div>
			<LaneLink word="is placed at" />
			<div className="remote-deploy-lane-col" data-col="target">
				{targetList.map(({ target, urlShown, isShown, isOlder }) => (
					<LaneNode
						key={target.targetId} Icon={Globe} name={target.name} tone={isShown ? 'ok' : undefined} isBusy={Boolean(target.actionIdActive)}
						sub={`${urlShortText(urlShown)}${isShown ? (isOlder ? ' · an older release' : '') : ' · shows nothing yet'}`}
						title={`The target ${target.name} at ${urlShown}${isShown ? '' : ': the product is not placed there yet'}`}
						onClick={() => act.target(target)}
					/>
				))}
				{targetList.length === 0 ? <LaneNode Icon={Globe} name="no target yet" sub="a target of the product gives it an address" isEmpty title="A target of the type product: an address that shows this product" onClick={act.targetNone} /> : null}
			</div>
		</div>
	);
});

// the button that places a product: at its target when it has one, at one chosen from a menu when
// it has several. Greyed, it says why: nothing to open, no target, a target at work
export const ProductPlaceButton = observer(function ProductPlaceButton({ store, lane, isPrimary = false }) {
	const { product, stopReason, targetList } = lane;
	const targetOne = targetList.length === 1 ? targetList[0].target : null;
	const reason = stopReason
		|| (targetList.length === 0 ? 'No target is made for it yet: New target makes one' : '')
		|| (targetOne ? store.targetBusyReasonGet(targetOne) : '');
	const place = (event) => {
		if (targetOne) return void store.releaseProductCreate(targetOne);
		return store.menuOpen({ kind: 'productPlace', id: product.productId, point: menuPointOf(event.currentTarget) });
	};
	return (
		<button
			type="button" className="doc-button" data-primary={isPrimary ? '' : undefined} disabled={Boolean(reason)}
			title={reason || (targetOne ? `Place every part of it at ${targetOne.name}, as one release` : 'Place every part of it at one of its targets, as one release')} onClick={place}
		>
			<Send size={12} aria-hidden="true" /><span>{targetList.length > 1 ? 'Place at…' : 'Place'}</span>
		</button>
	);
});
