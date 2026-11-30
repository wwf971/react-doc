import { useEffect, useRef, useState } from 'react';
import { observer } from 'mobx-react-lite';
import {
	AppWindow, Ban, Check, Copy, DoorOpen, Download, ExternalLink, FolderOpen, Globe, Hammer, History, Layers, MessageSquareText, Pencil, Plus, Rocket, Send, Star, StickyNote,
	Trash2, Undo2, Unlink, UserPlus,
} from 'lucide-react';
import { NumValue, SegmentedControl } from '@wwf971/react-comp-misc';
import { docMenuEntryBuild, docMenuSeparatorBuild } from '@wwf971/react-doc';
import { ActionLogPopup, ConfirmForm, FieldForm, RemoteMenu, RemotePopup } from '../../../console/comp-mdx/kit/RemoteDialog.jsx';
import { timeShort } from '../../../console/comp-mdx/kit/RemotePlace.jsx';
import { CellTwoLine, StatusBadge } from '../../../console/comp-mdx/kit/RemoteTable.jsx';
import {
	BUILD_STATE_BY_ID, DOMAIN_TONE_BY_ID, GATE_INTENT_LIST, PIN_CHOICE_LIST, RELEASE_TONE_BY_ID, buildIsOpen, buildVersionText, countText, domainNameProblemGet,
	gateAddressGet, gateKeyProblemGet, gateListSet, hostBuild, hostProblemGet, libraryChoiceSet, libraryListText, librarySlotListBuild, partListSet,
	partPathProblemGet, partPathText, pinSetReasonGet, pinVersionStartGet, placeBuild, policyText, portalOfText, productStopReasonGet, roleChoiceListBuild,
	sizeText, wordNextGet,
} from './deploy-format.js';
import { HistoryList } from './DeployPiece.jsx';
import { deploymentGo, targetNew } from './DeployPlaceTop.jsx';

// What opens over the console: the menu of a thing (its ⋯ and a right click, and the menus a value
// is chosen from: the environment of a deployment, the library of a slot), and the dialogs: the
// one field a thing is named or noted with, the question before a removal, a deployment made from
// a workspace and an environment, a build placed at a target, a name given below a domain, a
// domain attached, a history, the log of an action, and what changes a product (its permission,
// a part, its entry, a way in). A form is never part of a place: it opens here, from the thing it
// is about. The frame of a dialog, the form of one field, the question
// and the log of an action are those of every console (remote-console: RemoteDialog.jsx); here:
// what a deployment service offers.

// ------------------------------------------------------------------------------- menus

export function DeployMenu({ store, go }) {
	return <RemoteMenu store={store} go={go} build={menuBuild} />;
}

function addressOpen(url) {
	window.open(url, '_blank', 'noopener,noreferrer');
}

function addressCopy(store, url) {
	const copied = navigator.clipboard?.writeText(url);
	if (!copied) return store.noteSet('This page cannot copy: select the address instead.', true);
	return void copied.then(() => store.noteSet(`${url} is copied.`), () => store.noteSet('The address was not copied: select it instead.', true));
}

function menuBuild(store, menu, go) {
	const separator = docMenuSeparatorBuild('rule');
	if (menu.kind === 'deployment') {
		const deployment = store.deploymentGet(menu.id);
		const placeCount = deployment?.placeList?.length ?? 0;
		return {
			itemList: [
				...(menu.isOpenLeftOut ? [] : [docMenuEntryBuild('open', FolderOpen, 'Open')]),
				docMenuEntryBuild('build', Hammer, 'Build now', { title: 'Freeze what the workspace is now, and have a builder build it' }),
				docMenuEntryBuild('place', Send, 'Place at…', { reason: deployment?.buildReady ? '' : 'Nothing of it was built yet: build it first' }),
				docMenuEntryBuild('version', Layers, 'What it builds…', { title: 'What a build reads of its doc pages: what they hold now, or one version of each' }),
				separator,
				docMenuEntryBuild('rename', Pencil, 'Rename…'),
				docMenuEntryBuild('note', StickyNote, 'Note…'),
				docMenuSeparatorBuild('rule2'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', {
					reason: placeCount ? `${countText(placeCount, 'target shows', 'targets show')} it: withdraw it there first`
						: deployment?.productList?.length ? `The product ${deployment.productList[0].name} names it as a part: take it out there first` : '',
					isDanger: true,
				}),
			],
			act: {
				open: () => go(placeBuild('deployment', menu.id)),
				build: () => void store.buildCreate(deployment),
				place: () => store.dialogOpen({ kind: 'place', deploymentId: menu.id }),
				version: () => store.dialogOpen({ kind: 'deploymentVersion', deploymentId: menu.id }),
				rename: () => store.dialogOpen({ kind: 'rename', thing: 'deployment', id: menu.id, name: deployment?.name ?? '' }),
				note: () => store.dialogOpen({ kind: 'note', thing: 'deployment', id: menu.id, note: deployment?.note ?? '' }),
				remove: () => store.dialogOpen({ kind: 'remove', thing: 'deployment', id: menu.id, label: deployment?.name ?? '', says: 'Its builds are removed with it. The workspace, the environment and the targets stay.' }),
			},
		};
	}
	if (menu.kind === 'environment') {
		const environment = store.environmentGet(menu.id);
		const heldCount = store.deploymentListOfEnvironment(menu.id).length;
		return {
			itemList: [
				...(menu.isOpenLeftOut ? [] : [docMenuEntryBuild('open', FolderOpen, 'Open')]),
				docMenuEntryBuild('rename', Pencil, 'Rename…'),
				docMenuEntryBuild('note', StickyNote, 'Note…'),
				separator,
				docMenuEntryBuild('remove', Trash2, 'Remove…', { reason: heldCount ? `${countText(heldCount, 'deployment names', 'deployments name')} it: give them another one first` : '', isDanger: true }),
			],
			act: {
				open: () => go(placeBuild('environment', menu.id)),
				rename: () => store.dialogOpen({ kind: 'rename', thing: 'environment', id: menu.id, name: environment?.name ?? '' }),
				note: () => store.dialogOpen({ kind: 'note', thing: 'environment', id: menu.id, note: environment?.note ?? '' }),
				remove: () => store.dialogOpen({ kind: 'remove', thing: 'environment', id: menu.id, label: environment?.name ?? '', says: 'No deployment names it, and nothing else is removed with it. The libraries stay in the code service.' }),
			},
		};
	}
	if (menu.kind === 'target' || menu.kind === 'place') {
		// a target, from its own row or from where a deployment is placed (kind place: the same target)
		const target = store.targetGet(menu.id);
		const busy = store.targetBusyReasonGet(target);
		const giveReason = busy || store.domainReasonGet() || (store.domainNameList.length === 0 ? 'No domain is attached' : '');
		const isPlace = menu.kind === 'place';
		// a target made for a product is placed by itself: every part of its product, as one release
		const product = target?.product ? store.productGet(target.product.productId) : undefined;
		return {
			itemList: [
				...(menu.isOpenLeftOut ? [] : [docMenuEntryBuild('open', FolderOpen, isPlace ? 'Open the target' : 'Open')]),
				...(product && !isPlace ? [docMenuEntryBuild('placeProduct', Send, 'Place the product', { reason: store.productPlaceReasonGet(product, target), title: `Every part of ${product.name}, as one release` })] : []),
				docMenuEntryBuild('addressOpen', ExternalLink, 'Open its address', { title: 'In a new tab' }),
				docMenuEntryBuild('addressCopy', Copy, 'Copy its address'),
				docMenuEntryBuild('withdraw', Undo2, 'Withdraw', { reason: busy || (target?.release ? '' : 'It shows nothing'), title: 'Take what it shows off it: the build stays' }),
				...(isPlace ? [] : [
					docMenuEntryBuild('address', Plus, 'Give an address…', { reason: giveReason }),
					separator,
					docMenuEntryBuild('rename', Pencil, 'Rename…'),
					docMenuEntryBuild('note', StickyNote, 'Note…'),
					docMenuSeparatorBuild('rule2'),
					docMenuEntryBuild('remove', Trash2, 'Remove…', { reason: busy, isDanger: true }),
				]),
			],
			act: {
				open: () => go(placeBuild('target', menu.id)),
				placeProduct: () => void store.releaseProductCreate(target),
				addressOpen: () => addressOpen(target.url),
				addressCopy: () => addressCopy(store, target.url),
				withdraw: () => void store.releaseWithdraw(target),
				address: () => store.dialogOpen({ kind: 'addressAdd', endpoint: { kind: 'target', targetId: menu.id }, label: target?.name ?? '' }),
				rename: () => store.dialogOpen({ kind: 'rename', thing: 'target', id: menu.id, name: target?.name ?? '' }),
				note: () => store.dialogOpen({ kind: 'note', thing: 'target', id: menu.id, note: target?.note ?? '' }),
				remove: () => store.dialogOpen({
					kind: 'remove', thing: 'target', id: menu.id, label: target?.name ?? '',
					says: `${target?.release ? `What it shows (${product ? `the product ${product.name}` : target.release.deploymentName}) is taken off it. ` : ''}Its generated address${target?.addressList?.length ? ` and the ${countText(target.addressList.length, 'name', 'names')} given to it stop` : ' stops'} working. The builds stay.`,
				}),
			},
		};
	}
	if (menu.kind === 'build') {
		const build = store.buildGet(menu.id).build;
		const isOpen = buildIsOpen(build);
		const notBuilt = build?.status === 'built' ? '' : isOpen ? 'It is not ended yet' : 'It was not built';
		const shownCount = (store.deploymentGet(build?.deploymentId)?.placeList ?? []).filter((place) => place.buildId === menu.id).length;
		return {
			itemList: [
				...(menu.isOpenLeftOut ? [] : [docMenuEntryBuild('open', FolderOpen, 'Open')]),
				docMenuEntryBuild('place', Send, 'Place at…', { reason: notBuilt }),
				docMenuEntryBuild('cancel', Ban, 'Cancel', { reason: isOpen ? '' : 'It is ended', title: 'A build that waits or is with a builder is stopped' }),
				separator,
				docMenuEntryBuild('bundle', Download, 'Download the bundle', { reason: notBuilt, title: 'One zip of what was built' }),
				docMenuEntryBuild('source', Download, 'Download the source', { reason: build?.status === 'sourcing' ? 'Its source is being read' : '', title: 'One zip of the workspace and its doc pages, as they were' }),
				docMenuEntryBuild('log', Download, 'Download the log', { reason: isOpen ? 'A builder has not ended it yet' : '', title: 'What the builder said while it built' }),
				docMenuSeparatorBuild('rule2'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', { reason: shownCount ? `${countText(shownCount, 'target shows', 'targets show')} this build: place another one there, or withdraw it` : '', isDanger: true }),
			],
			act: {
				open: () => go(placeBuild('build', menu.id)),
				place: () => store.dialogOpen({ kind: 'place', deploymentId: build.deploymentId, buildId: menu.id }),
				cancel: () => void store.buildCancel(build),
				bundle: () => void store.buildDownload(menu.id, 'bundle'),
				source: () => void store.buildDownload(menu.id, 'source'),
				log: () => void store.buildDownload(menu.id, 'log'),
				remove: () => store.dialogOpen({
					kind: 'remove', thing: 'build', id: menu.id, build, label: `the build of ${build?.deploymentName ?? ''} asked ${timeShort(build?.timeCreated)}`,
					says: `Its bundle, its source and its log are removed.${isOpen ? ' It is canceled first.' : ''}`,
				}),
			},
		};
	}
	if (menu.kind === 'release') {
		const { release } = menu;
		const history = () => store.dialogOpen({
			kind: 'history', title: 'A release', what: `${release.productName || release.deploymentName} at ${release.targetName}`, historyList: release.statusHistory, toneById: RELEASE_TONE_BY_ID,
		});
		if (release.productId) {
			// a release of a product: every part as it was placed. a product is placed as it is now, so no part of it is placed again alone
			const product = store.productGet(release.productId);
			return {
				itemList: [
					docMenuEntryBuild('product', FolderOpen, 'Open the product', { reason: product ? '' : 'It is gone' }),
					...(release.partList ?? []).map((part) => docMenuEntryBuild(`build:${part.buildId}`, FolderOpen, `Open the build of /${part.path}`, { title: `${part.deploymentName}, as it was placed` })),
					separator,
					docMenuEntryBuild('history', History, 'History'),
				],
				act: {
					product: () => go(placeBuild('product', release.productId)),
					...Object.fromEntries((release.partList ?? []).map((part) => [`build:${part.buildId}`, () => go(placeBuild('build', part.buildId))])),
					history,
				},
			};
		}
		const target = store.targetGet(release.targetId);
		const againReason = store.targetBusyReasonGet(target) || (target?.release?.releaseId === release.releaseId ? 'It is what the target shows now' : '') || (store.deploymentGet(release.deploymentId) ? '' : 'Its deployment is gone');
		return {
			itemList: [
				docMenuEntryBuild('build', FolderOpen, 'Open the build'),
				docMenuEntryBuild('deployment', FolderOpen, 'Open the deployment', { reason: store.deploymentGet(release.deploymentId) ? '' : 'It is gone' }),
				docMenuEntryBuild('again', Send, 'Place this build again…', { reason: againReason, title: 'The way back: the target shows this build again' }),
				separator,
				docMenuEntryBuild('history', History, 'History'),
			],
			act: {
				build: () => go(placeBuild('build', release.buildId)),
				deployment: () => deploymentGo(store, go, release.deploymentId, 'place'),
				again: () => store.dialogOpen({ kind: 'place', deploymentId: release.deploymentId, buildId: release.buildId, targetId: release.targetId }),
				history,
			},
		};
	}
	if (menu.kind === 'environmentPick') {
		// the environment a deployment is built under: one of the account's, the one it has marked
		const deployment = store.deploymentGet(menu.id);
		const { environmentList } = store;
		const isOther = Boolean(deployment?.environmentOwner);
		// a workspace made of a template may be under the environment the owner of the template offers
		const templateName = deployment?.source?.templateName || '';
		return {
			itemList: [
				...environmentList.map((one) => docMenuEntryBuild(one.environmentId, !isOther && one.environmentId === deployment?.environmentId ? Check : null, one.name, { title: one.note || libraryListText(one.libraryList) })),
				...(deployment?.source?.templateId ? [docMenuEntryBuild('offered', isOther ? Check : null, `The one offered to it${templateName ? ` (made of ${templateName})` : ''}`, {
					title: 'The environment the owner of the template of its workspace offers: its libraries are the owner\'s, read for every build',
				})] : []),
				separator,
				docMenuEntryBuild('open', FolderOpen, `Open ${deployment?.environmentName ?? 'it'}`, { reason: isOther ? 'It is an environment of another account: it is named here, and opened by its owner' : '' }),
			],
			act: {
				...Object.fromEntries(environmentList.map((one) => [one.environmentId, () => { if (isOther || one.environmentId !== deployment.environmentId) void store.deploymentEnvironmentSet(deployment, one.environmentId); }])),
				offered: () => { if (!isOther) void store.deploymentEnvironmentOfferedSet(deployment); },
				open: () => go(placeBuild('environment', deployment.environmentId)),
			},
		};
	}
	if (menu.kind === 'offerAdd') {
		// a template of the account added to those an environment is offered to the instances of
		const environment = store.environmentGet(menu.id);
		const offerIdList = (environment?.offer?.templateList ?? []).map((one) => one.templateId);
		const templateList = (store.sourceGet().vault?.templateList ?? []).filter((template) => template.kind === 'workspace' && !offerIdList.includes(template.templateId));
		return {
			itemList: templateList.map((template) => docMenuEntryBuild(template.templateId, null, template.name, { reason: template.version ? '' : 'It has no version yet', title: 'A workspace another account makes of it is built under this environment' })),
			act: Object.fromEntries(templateList.map((template) => [template.templateId, () => void store.environmentOfferSet(environment, [...offerIdList, template.templateId])])),
		};
	}
	if (menu.kind === 'librarySlot') {
		// the library of one type an environment takes: one the code service exposes, or none
		const environment = store.environmentGet(menu.id);
		const slot = librarySlotListBuild(environment, store.sourceGet().code?.libraryList).find((one) => one.libraryType === menu.libraryType);
		const choiceList = slot?.choiceList ?? [];
		const chosen = slot?.chosen;
		const set = (library) => void store.environmentLibrarySet(environment, libraryChoiceSet(environment, menu.libraryType, library));
		return {
			itemList: [
				docMenuEntryBuild('none', chosen ? null : Check, 'No library', { title: 'The builder decides what of this type it brings' }),
				...choiceList.map((library) => {
					const isChosen = chosen?.libraryId === library.libraryId;
					const isNewer = isChosen && library.revision !== chosen.revision;
					return docMenuEntryBuild(library.libraryId, isChosen && !isNewer ? Check : null, isNewer ? `${library.name} · take revision ${library.revision}` : `${library.name} · revision ${library.revision}`, { title: countText(library.entryCount ?? 0, 'entry', 'entries') });
				}),
			],
			act: {
				none: () => { if (chosen) set(null); },
				...Object.fromEntries(choiceList.map((library) => [library.libraryId, () => { if (chosen?.libraryId !== library.libraryId || chosen.revision !== library.revision) set(library); }])),
			},
		};
	}
	if (menu.kind === 'product' || menu.kind === 'productPlace') {
		// a product, from its lane, its row or its place; productPlace: only where it is placed (its Place button, with several targets)
		const product = store.productGet(menu.id);
		const changeReason = store.productChangeReasonGet();
		const targetList = store.targetListOfProduct(menu.id);
		const placeList = targetList.length
			? targetList.map((target) => docMenuEntryBuild(`place:${target.targetId}`, Send, targetList.length === 1 ? 'Place' : `Place at ${target.name}`, { reason: store.productPlaceReasonGet(product, target), title: 'Every part of it, as one release' }))
			: [docMenuEntryBuild('placeNone', Send, 'Place', { reason: productStopReasonGet(product) || 'No target is made for it yet: New target makes one' })];
		const placeAct = Object.fromEntries(targetList.map((target) => [`place:${target.targetId}`, () => void store.releaseProductCreate(target)]));
		if (menu.kind === 'productPlace') return { itemList: placeList, act: placeAct };
		return {
			itemList: [
				...(menu.isOpenLeftOut ? [] : [docMenuEntryBuild('open', FolderOpen, 'Open')]),
				...placeList,
				docMenuEntryBuild('target', Plus, 'New target', { title: 'A target of this product, made at once with an address of its own' }),
				separator,
				docMenuEntryBuild('rename', Pencil, 'Rename…', { reason: changeReason }),
				docMenuEntryBuild('says', MessageSquareText, 'What it says…', { reason: changeReason, title: 'The line its ways in say below its name' }),
				docMenuEntryBuild('note', StickyNote, 'Note…', { reason: changeReason }),
				docMenuSeparatorBuild('rule2'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', { reason: changeReason || (targetList.length ? `${countText(targetList.length, 'target is', 'targets are')} made for it: remove ${targetList.length === 1 ? 'it' : 'them'} first` : ''), isDanger: true }),
			],
			act: {
				...placeAct,
				open: () => go(placeBuild('product', menu.id)),
				target: () => void store.targetProductCreate(product),
				rename: () => store.dialogOpen({ kind: 'rename', thing: 'product', id: menu.id, name: product?.name ?? '' }),
				says: () => store.dialogOpen({ kind: 'productSays', productId: menu.id, says: product?.says ?? '' }),
				note: () => store.dialogOpen({ kind: 'note', thing: 'product', id: menu.id, note: product?.note ?? '' }),
				remove: () => store.dialogOpen({ kind: 'remove', thing: 'product', id: menu.id, label: product?.name ?? '', says: 'Its parts stay: the deployments it names are free again. Nobody is given or taken a role by it.' }),
			},
		};
	}
	if (menu.kind === 'productGate') {
		// one way in of a product: menu.id the product, menu.key its word
		const product = store.productGet(menu.id);
		const gate = product?.gateList.find((one) => one.key === menu.key);
		const changeReason = store.productChangeReasonGet();
		// its address at a target of the product: one that shows it first, at the name given to it when it has one
		const targetList = store.targetListOfProduct(menu.id);
		const target = targetList.find((one) => one.release) ?? targetList[0];
		const url = target && gate ? gateAddressGet((target.addressList ?? []).find((one) => one.status === 'live')?.url ?? target.url, gate.key) : '';
		const noAddress = target ? '' : 'No target is made for the product yet: a way in has an address at each';
		return {
			itemList: [
				docMenuEntryBuild('edit', Pencil, 'Change…', { reason: changeReason, title: 'Its word, what it says, what its form opens with, its sign-up policy' }),
				docMenuEntryBuild('default', Star, 'Make it the default', { reason: changeReason || (gate?.isDefault ? 'It is the default already: where a visitor without a cookie is sent' : ''), title: 'Where a visitor without a cookie is sent' }),
				separator,
				docMenuEntryBuild('addressOpen', ExternalLink, 'Open its address', { reason: noAddress || (target.release ? '' : 'The product is not placed there yet: the address answers nothing'), title: 'In a new tab' }),
				docMenuEntryBuild('addressCopy', Copy, 'Copy its address', { reason: noAddress }),
				docMenuSeparatorBuild('rule2'),
				docMenuEntryBuild('remove', Trash2, 'Remove…', { reason: changeReason, isDanger: true }),
			],
			act: {
				edit: () => store.dialogOpen({ kind: 'productGate', productId: menu.id, key: menu.key }),
				default: () => void store.productGateSet(product, gateListSet(product.gateList, menu.key, { ...gate, isDefault: true })),
				addressOpen: () => addressOpen(url),
				addressCopy: () => addressCopy(store, url),
				remove: () => store.dialogOpen({
					kind: 'remove', thing: 'productGate', id: menu.id, key: menu.key, label: `the way in /${menu.key}`,
					says: `Its address stops being a way in at every target of ${product?.name ?? 'the product'}, within seconds.${gate?.isDefault && product.gateList.length > 1 ? ' The first one left becomes the default.' : ''}${product?.gateList.length === 1 ? ' The product then has the plain way in, which signs in.' : ''}`,
				}),
			},
		};
	}
	if (menu.kind === 'productGateAdd') {
		// a way in made at once, in one of the two sorts there are; its words are changed after
		const product = store.productGet(menu.id);
		const usedList = [...(product?.gateList ?? []).map((one) => one.key), ...(product?.partList ?? []).map((one) => one.path)];
		// the sign-up policy that gives the role of the product, when the backend has one
		const policy = (store.productCheckGet(menu.id).check?.policyList ?? []).find((one) => one.isRoleGiven);
		const keySignIn = wordNextGet('signin', usedList);
		const keySignUp = wordNextGet('join', usedList);
		const add = (gate) => void store.productGateSet(product, gateListSet(product.gateList, '', gate));
		return {
			itemList: [
				docMenuEntryBuild('signIn', DoorOpen, 'A way in to sign in', { title: `Made at once, at /${keySignIn}: nobody registers there` }),
				docMenuEntryBuild('signUp', UserPlus, 'A way in to register', {
					title: policy ? `Made at once, at /${keySignUp}: a person registers there under the sign-up policy ${policy.name}, which gives the role of the product`
						: `Made at once, at /${keySignUp}. No sign-up policy of the backend gives the role of the product yet: its policy is picked after`,
				}),
			],
			act: {
				signIn: () => add({ key: keySignIn, intent: 'signIn' }),
				signUp: () => add({ key: keySignUp, intent: 'signUp', policy: policy?.name ?? '' }),
			},
		};
	}
	if (menu.kind === 'productPart') {
		// one part of a product: menu.id the product, menu.path its path
		const product = store.productGet(menu.id);
		const part = product?.partList.find((one) => one.path === menu.path);
		const deployment = store.deploymentGet(part?.deploymentId);
		const changeReason = store.productChangeReasonGet();
		return {
			itemList: [
				docMenuEntryBuild('open', FolderOpen, 'Open the deployment', { reason: deployment ? '' : 'It is gone' }),
				docMenuEntryBuild('build', Hammer, 'Build now', { reason: deployment ? '' : 'Its deployment is gone', title: 'Freeze what its workspace is now, and have a builder build it. A release places the latest build that was built' }),
				separator,
				docMenuEntryBuild('edit', Pencil, 'Change…', { reason: changeReason, title: 'Its path, or the deployment it is' }),
				docMenuEntryBuild('remove', Trash2, 'Take it out…', { reason: changeReason, isDanger: true }),
			],
			act: {
				open: () => deploymentGo(store, go, part.deploymentId),
				build: () => void store.buildCreate(deployment),
				edit: () => store.dialogOpen({ kind: 'productPart', productId: menu.id, path: menu.path }),
				remove: () => store.dialogOpen({
					kind: 'remove', thing: 'productPart', id: menu.id, path: menu.path, label: `the part at ${partPathText(menu.path)} (${part?.deploymentName ?? ''})`,
					says: `The deployment stays. What the targets of ${product?.name ?? 'the product'} show does not change until the next release${part?.isEntry ? ', which needs a part at / again' : ''}.`,
				}),
			},
		};
	}
	if (menu.kind === 'productPartAdd') {
		// a deployment of the account made a part at once: at / while the product has no entry part,
		// else at a word made of its name; the path is changed after
		const product = store.productGet(menu.id);
		const isEntryFree = !(product?.partList ?? []).some((one) => one.isEntry);
		const usedList = [...(product?.gateList ?? []).map((one) => one.key), ...(product?.partList ?? []).map((one) => one.path)];
		const choiceList = store.deploymentList.map((deployment) => ({ deployment, path: isEntryFree ? '' : wordNextGet(deployment.name, usedList) }));
		if (choiceList.length === 0) return { itemList: [docMenuEntryBuild('none', Rocket, 'No deployment yet', { reason: 'The account has no deployment: make one first, of a workspace of the vault' })], act: {} };
		return {
			itemList: choiceList.map(({ deployment, path }) => docMenuEntryBuild(deployment.deploymentId, Rocket, `${deployment.name} · at ${partPathText(path)}`, {
				title: `${isEntryFree ? 'The entry part: what the address of the product opens' : `Shown below the address, at ${partPathText(path)}`}${deployment.buildReady ? '' : '. It has no build that was built yet'}`,
			})),
			act: Object.fromEntries(choiceList.map(({ deployment, path }) => [deployment.deploymentId, () => void store.productPartSet(product, partListSet(product.partList, undefined, { path, deploymentId: deployment.deploymentId }))])),
		};
	}
	if (menu.kind === 'targetNew') {
		// which kind of target is made: of one deployment, or of a product of the account
		return {
			itemList: [
				docMenuEntryBuild('static', Globe, 'A target of one deployment', { title: 'An address that shows one build of one deployment, seen as that deployment says' }),
				...store.productList.map((product) => docMenuEntryBuild(product.productId, AppWindow, `A target of the product ${product.name}`, { title: 'An address that shows this product: every part of it, seen by who holds its role' })),
			],
			act: {
				static: () => void targetNew(store, go),
				...Object.fromEntries(store.productList.map((product) => [product.productId, async () => {
					const result = await store.targetProductCreate(product);
					if (result.code === 0) go(placeBuild('target', result.data.target.targetId));
				}])),
			},
		};
	}
	if (menu.kind === 'domain') {
		const domain = store.domainGet(menu.id);
		return {
			itemList: [
				docMenuEntryBuild('history', History, 'History'),
				separator,
				docMenuEntryBuild('detach', Unlink, 'Detach…', { reason: menu.detachReason ?? '', isDanger: true }),
			],
			act: {
				history: () => store.dialogOpen({ kind: 'history', title: 'A domain', what: domain?.name ?? '', historyList: domain?.statusHistory, toneById: DOMAIN_TONE_BY_ID }),
				detach: () => store.dialogOpen({ kind: 'remove', thing: 'domain', id: menu.id, label: domain?.name ?? '', says: 'No name lies below it, and no name is given below it afterwards. The generated addresses work as ever.' }),
			},
		};
	}
	return { itemList: [], act: {} };
}

// ----------------------------------------------------------------------------- dialogs

export const DeployDialog = observer(function DeployDialog({ store, go }) {
	const { dialog } = store;
	const kind = dialog?.kind ?? '';
	return (
		<>
			<RemotePopup panelId="remoteDeployRename" title="Rename" isOpen={kind === 'rename'} onClose={store.dialogClose}>
				<RenameForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployNote" title="Note" isOpen={kind === 'note'} onClose={store.dialogClose}>
				<NoteForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployRemove" title={dialog?.thing === 'domain' ? 'Detach a domain' : 'Remove'} isOpen={kind === 'remove'} onClose={store.dialogClose}>
				<RemoveForm store={store} dialog={dialog} go={go} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployNew" title="New deployment" isOpen={kind === 'deploymentNew'} onClose={store.dialogClose}>
				<DeploymentNewForm store={store} go={go} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployVersion" title="What it builds" isOpen={kind === 'deploymentVersion'} onClose={store.dialogClose}>
				<DeploymentVersionForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployPlace" title="Place at a target" isOpen={kind === 'place'} onClose={store.dialogClose}>
				<PlaceForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployAddress" title="Give an address" isOpen={kind === 'addressAdd'} onClose={store.dialogClose}>
				<AddressAddForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployDomain" title="Attach a domain" isOpen={kind === 'domainAttach'} onClose={store.dialogClose}>
				<DomainAttachForm store={store} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployProductSays" title="What it says" isOpen={kind === 'productSays'} onClose={store.dialogClose}>
				<ProductSaysForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployProductPermission" title="Permission" isOpen={kind === 'productPermission'} onClose={store.dialogClose}>
				<ProductPermissionForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployProductEntry" title="Entry" isOpen={kind === 'productEntry'} onClose={store.dialogClose}>
				<ProductEntryForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployProductPart" title="A part of the product" isOpen={kind === 'productPart'} onClose={store.dialogClose}>
				<ProductPartForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployProductGate" title="A way in" isOpen={kind === 'productGate'} onClose={store.dialogClose}>
				<ProductGateForm store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployViewHistory" title="Who saw it" isOpen={kind === 'viewHistory'} onClose={store.dialogClose}>
				<ViewHistory store={store} dialog={dialog} />
			</RemotePopup>
			<RemotePopup panelId="remoteDeployHistory" title={dialog?.title ?? 'History'} isOpen={kind === 'history'} onClose={store.dialogClose}>
				<StatusHistory store={store} dialog={dialog} />
			</RemotePopup>
			<ActionLogPopup store={store} go={go} panelId="remoteDeployAction" />
		</>
	);
});

function metaSet(store, dialog, patch) {
	if (dialog.thing === 'deployment') return store.deploymentMetaSet(dialog.id, patch);
	if (dialog.thing === 'environment') return store.environmentMetaSet(dialog.id, patch);
	if (dialog.thing === 'product') return store.productMetaSet(dialog.id, patch);
	return store.targetMetaSet(dialog.id, patch);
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
		const { thing } = dialog;
		// a way in or a part of a product is taken out of its list: the product is given the list without it
		const product = thing === 'productGate' || thing === 'productPart' ? store.productGet(dialog.id) : undefined;
		const result = thing === 'deployment' ? await store.deploymentDelete(dialog.id)
			: thing === 'environment' ? await store.environmentDelete(dialog.id)
				: thing === 'target' ? await store.targetDelete(dialog.id)
					: thing === 'build' ? await store.buildDelete(dialog.build)
						: thing === 'domain' ? await store.domainDetach(store.domainGet(dialog.id) ?? { domainId: dialog.id, name: dialog.label })
							: thing === 'product' ? await store.productDelete(dialog.id)
								: thing === 'productGate' ? await store.productGateSet(product, gateListSet(product.gateList, dialog.key, null), { isQuiet: true })
									: thing === 'productPart' ? await store.productPartSet(product, partListSet(product.partList, dialog.path, null), { isQuiet: true })
										: await store.addressDelete(dialog.address);
		if (result.code === 0) {
			store.dialogClose();
			// the place of what is removed is no place any more: the list it was in
			if (thing === 'deployment' || thing === 'environment' || thing === 'target' || thing === 'product') go(placeBuild(thing));
			if (thing === 'build') deploymentGo(store, go, dialog.build.deploymentId, 'build');
		}
		return result;
	};
	if (dialog.thing === 'domain') return <ConfirmForm what={<>Detach <b>{dialog.label}</b>?</>} says={dialog.says} actionLabel="Detach" busyLabel="Detaching" onCancel={store.dialogClose} onConfirm={remove} />;
	return <ConfirmForm what={<>Remove <b>{dialog.label}</b>?</>} says={dialog.says} onCancel={store.dialogClose} onConfirm={remove} />;
}

// one row of a list a thing is chosen from: the whole row is the choice
function PickRow({ name, value, isChosen, onChoose, main, sub, reason = '', title }) {
	return (
		<label className="doc-console-list-row remote-deploy-pick" data-muted={reason ? '' : undefined} title={reason || title}>
			<input type="radio" name={name} value={value} checked={isChosen} disabled={Boolean(reason)} onChange={onChoose} />
			<CellTwoLine main={main} sub={sub} />
		</label>
	);
}

// the choice of the environment offered to a workspace made of a template (it has no id of the account)
const ENVIRONMENT_OFFERED = '__offered__';

// a deployment is one workspace of a vault under one environment: both are picked here, the
// workspaces as the vault service lists them now. A workspace made of a template whose owner offers
// an environment to it starts under that one
const DeploymentNewForm = observer(function DeploymentNewForm({ store, go }) {
	const source = store.sourceGet();
	// what the vault holds is asked again whenever the dialog opens
	useEffect(() => { void store.sourceRead(); }, [store]);
	const [pick, pickSet] = useState(null);
	// '' : the service chooses (the first of the account, or one made); ENVIRONMENT_OFFERED: the one offered to the workspace
	const [environmentId, environmentIdSet] = useState(store.environmentList[0]?.environmentId ?? '');
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	const { vault } = source;
	const vaultList = [];
	for (const workspace of vault?.workspaceList ?? []) {
		let one = vaultList.find((other) => other.vaultId === workspace.vaultId);
		if (!one) vaultList.push(one = { vaultId: workspace.vaultId, vaultName: workspace.vaultName, workspaceList: [] });
		one.workspaceList.push(workspace);
	}
	const unreached = vault && !vault.isReached ? `The vault service was not reached: ${vault.message || 'no reason was given'}` : source.state === 'error' ? `The vault service could not be asked: ${source.message}` : '';
	const reason = !pick ? 'Pick a workspace first' : '';
	// the environment the owner of the template of the workspace picked offers to it, when one does
	const offered = pick?.template?.environmentOffered?.ownerId ? pick.template.environmentOffered : null;
	const workspacePick = (workspace) => {
		pickSet({ vaultId: workspace.vaultId, workspaceId: workspace.workspaceId, template: workspace.template });
		// a workspace made of a template starts under what is offered to it; another one never is
		const isOffered = Boolean(workspace.template?.environmentOffered?.ownerId);
		environmentIdSet((before) => (isOffered ? ENVIRONMENT_OFFERED : before === ENVIRONMENT_OFFERED ? store.environmentList[0]?.environmentId ?? '' : before));
	};
	const make = async () => {
		stateSet({ isBusy: true, message: '' });
		// an offered environment is never named by its id: without one, the service takes it
		const result = await store.deploymentCreate({ vaultId: pick.vaultId, workspaceId: pick.workspaceId, environmentId: environmentId === ENVIRONMENT_OFFERED ? undefined : environmentId || undefined });
		if (result.code !== 0) return stateSet({ isBusy: false, message: result.message });
		store.dialogClose();
		return go(placeBuild('deployment', result.data.deployment.deploymentId));
	};
	return (
		<div className="doc-auth-form">
			<div className="doc-auth-field-label">The workspace it shows, of a vault</div>
			{unreached ? (
				<div className="doc-note" data-error>{unreached}. <button type="button" className="doc-auth-link" onClick={() => void store.sourceRead()}>Ask again</button></div>
			) : null}
			{!vault && !unreached ? <div className="doc-status">Asking the vault service</div> : null}
			{vault?.isReached && vaultList.length === 0 ? <div className="doc-note">The vaults of the account hold no workspace. Make one in the vault console: a workspace is what is deployed.</div> : null}
			<div className="remote-deploy-pick-box">
				{vaultList.map((one) => (
					<div key={one.vaultId} className="remote-deploy-group">
						<div className="remote-deploy-group-title">{one.vaultName}</div>
						<div className="doc-console-list remote-deploy-tight remote-deploy-natural">
							{one.workspaceList.map((workspace) => {
								const usedList = store.deploymentList.filter((deployment) => deployment.source?.vaultId === workspace.vaultId && deployment.source?.workspaceId === workspace.workspaceId);
								return (
									<PickRow
										key={workspace.workspaceId} name="remote-deploy-workspace" value={workspace.workspaceId}
										isChosen={pick?.vaultId === workspace.vaultId && pick?.workspaceId === workspace.workspaceId} onChoose={() => workspacePick(workspace)}
										main={workspace.name}
										sub={`${workspace.mountList.length ? `mounts ${workspace.mountList.map((mount) => mount.alias).join(', ')}` : 'mounts no doc page: nothing to build'}${workspace.template ? ` · made of ${workspace.template.templateName || 'a template'}` : ''}${usedList.length ? ` · deployed already as ${usedList.map((deployment) => deployment.name).join(', ')}` : ''}`}
									/>
								);
							})}
						</div>
					</div>
				))}
			</div>
			<div className="doc-auth-field-label">The environment it is built under</div>
			<div className="doc-console-list remote-deploy-tight remote-deploy-pick-list">
				{offered ? (
					<PickRow
						name="remote-deploy-environment" value={ENVIRONMENT_OFFERED} isChosen={environmentId === ENVIRONMENT_OFFERED} onChoose={() => environmentIdSet(ENVIRONMENT_OFFERED)}
						main={`${offered.name} · of ${offered.ownerName || 'the owner of its template'}`}
						sub={`offered to the workspaces made of ${pick.template.templateName || 'its template'}: what its doc pages are built from`}
					/>
				) : null}
				{store.environmentList.length === 0 && !offered ? <div className="doc-console-list-empty">The account has no environment: one named Default is made, with no library.</div> : null}
				{store.environmentList.map((one) => (
					<PickRow
						key={one.environmentId} name="remote-deploy-environment" value={one.environmentId} isChosen={environmentId === one.environmentId} onChoose={() => environmentIdSet(one.environmentId)}
						main={one.name} sub={libraryListText(one.libraryList)}
					/>
				))}
			</div>
			<div className="doc-auth-note">It is made at once and builds nothing yet. It starts seen by its owner only: who sees it is set at the deployment.</div>
			<div className="doc-auth-message" data-error={state.message ? '' : undefined}>{state.message}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="button" className="doc-button" data-primary disabled={Boolean(reason) || state.isBusy} title={reason || 'Make the deployment, and open it'} onClick={() => void make()}>{state.isBusy ? 'Making' : 'Make'}</button>
			</div>
		</div>
	);
});

// which versions of its doc pages a deployment builds: what they hold now, the latest version of
// each, or one version of each chosen (among 1 to its latest, as its check says). dialog: { deploymentId }
const DeploymentVersionForm = observer(function DeploymentVersionForm({ store, dialog }) {
	const deployment = store.deploymentGet(dialog.deploymentId);
	const read = store.checkGet(dialog.deploymentId);
	// the versions there are now are read when it opens: one pushed since is a choice
	useEffect(() => { void store.checkRead(dialog.deploymentId); }, [store, dialog.deploymentId]);
	const mountList = read.check?.source?.mountList ?? [];
	const pin = deployment?.pin ?? { mode: 'live', versionByDocPageId: {} };
	const [choice, choiceSet] = useState(pin.mode === 'version' ? 'version' : 'live');
	const [versionChosen, versionChosenSet] = useState(null);
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	if (!deployment) return <div className="doc-note" data-error>The deployment is gone meanwhile.</div>;
	const versionByDocPageId = versionChosen ?? pinVersionStartGet(pin, mountList);
	const reason = !read.check ? (read.state === 'error' ? `Its doc pages could not be read: ${read.message}` : 'Reading the versions of its doc pages') : pinSetReasonGet(pin, choice, versionByDocPageId, mountList);
	const set = async () => {
		stateSet({ isBusy: true, message: '' });
		const result = await store.deploymentVersionSet(deployment, choice, versionByDocPageId);
		if (result.code !== 0) return stateSet({ isBusy: false, message: result.message });
		return store.dialogClose();
	};
	const versionSet = (docPageId, version) => versionChosenSet({ ...versionByDocPageId, [docPageId]: version });
	return (
		<div className="doc-auth-form">
			<div className="doc-console-wrap">What a build of <b>{deployment.name}</b> reads of the doc pages its workspace mounts. The workspace folder itself is read as it is. A change shows with the next build.</div>
			<div className="doc-console-list remote-deploy-tight">
				{PIN_CHOICE_LIST.map((one) => (
					<PickRow key={one.id} name="remote-deploy-pin" value={one.id} isChosen={choice === one.id} onChoose={() => choiceSet(one.id)} main={one.label} sub={one.says} />
				))}
			</div>
			<div className="doc-auth-field-label">{choice === 'version' ? 'The version of each' : choice === 'latest' ? 'Each at' : 'Each, as it is now'}</div>
			<div className="doc-console-list remote-deploy-tight remote-deploy-pick-list is-long">
				{!read.check ? <div className="doc-console-list-empty">{read.state === 'error' ? read.message : 'Reading its doc pages'}</div> : null}
				{read.check && mountList.length === 0 ? <div className="doc-console-list-empty">The workspace mounts no doc page.</div> : null}
				{mountList.map((mount) => {
					const versionNow = Number(versionByDocPageId[mount.docPageId]) || 0;
					const sub = `${mount.alias}${mount.isMain ? ' · the main doc page' : ''} · ${mount.versionLast ? `the latest is ${mount.versionLast}` : 'no version yet'}`;
					return (
						<div key={mount.docPageId} className="doc-console-list-row remote-deploy-version-row">
							<CellTwoLine main={mount.name} sub={sub} />
							<span className="remote-deploy-version-pick">
								{choice === 'live' ? <span className="doc-console-cell-sub">revision {mount.revision}{mount.versionAt ? `, as version ${mount.versionAt}` : ''}</span> : null}
								{choice === 'latest' ? <span className="doc-console-cell-sub">{mount.versionLast ? `version ${mount.versionLast}` : 'none: freeze one first'}</span> : null}
								{choice === 'version' && mount.versionLast > 0 && mount.versionLast <= 6 ? (
									<SegmentedControl
										data={{ valueSelected: String(versionNow), segList: Array.from({ length: mount.versionLast }, (_one, index) => ({ value: String(index + 1), label: String(index + 1) })) }}
										config={{ widthModeSegment: 'auto' }}
										onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') versionSet(mount.docPageId, Number(eventData.valueSelected)); }}
									/>
								) : null}
								{choice === 'version' && mount.versionLast > 6 ? (
									<NumValue data={{ value: versionNow || mount.versionLast }} config={{ min: 1, max: mount.versionLast, step: 1 }} onEvent={(eventType, eventData) => { if (eventType === 'valueChangeAttempt') versionSet(mount.docPageId, Number(eventData.value)); }} />
								) : null}
								{choice === 'version' && !mount.versionLast ? <span className="doc-console-cell-sub">none: freeze one first</span> : null}
							</span>
						</div>
					);
				})}
			</div>
			<div className="doc-auth-note">A version removed since, or a doc page mounted since, stops a build: its check says so, and its versions are set again here.</div>
			<div className="doc-auth-message" data-error={state.message ? '' : undefined}>{state.message}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="button" className="doc-button" data-primary disabled={Boolean(reason) || state.isBusy} title={reason || 'Set it: the next build reads this'} onClick={() => void set()}>{state.isBusy ? 'Setting' : 'Set'}</button>
			</div>
		</div>
	);
});

// a build of a deployment placed at a target: the target is chosen, and, when it is not the
// latest one that was built, the build. dialog: { deploymentId, buildId?, targetId? }
const PlaceForm = observer(function PlaceForm({ store, dialog }) {
	const deployment = store.deploymentGet(dialog.deploymentId);
	const buildRead = store.buildListOfDeployment(dialog.deploymentId);
	const builtList = buildRead.buildList.filter((build) => build.status === 'built');
	const { targetList } = store;
	const [buildId, buildIdSet] = useState(dialog.buildId ?? '');
	// a target made for a product shows that product only: it takes the release of no single deployment
	const targetOpenList = targetList.filter((one) => !one.product);
	const [targetId, targetIdSet] = useState(dialog.targetId ?? (targetOpenList.length === 1 ? targetOpenList[0].targetId : ''));
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	if (!deployment) return <div className="doc-note" data-error>The deployment is gone meanwhile.</div>;
	const buildChosenId = buildId || builtList[0]?.buildId || '';
	const target = store.targetGet(targetId);
	const reason = !buildChosenId ? 'Nothing of it was built yet: build it first' : !target ? 'Choose a target first' : store.targetBusyReasonGet(target);
	const place = async () => {
		stateSet({ isBusy: true, message: '' });
		const result = await store.releaseCreate({ deploymentId: deployment.deploymentId, targetId, buildId: buildChosenId });
		if (result.code !== 0) return stateSet({ isBusy: false, message: result.message });
		return store.dialogClose();
	};
	const targetMake = async () => {
		const result = await store.targetCreate();
		if (result.code === 0) targetIdSet(result.data.target.targetId);
		else stateSet({ isBusy: false, message: result.message });
	};
	return (
		<div className="doc-auth-form">
			<div className="doc-console-wrap">Place a build of <b>{deployment.name}</b> at a target. Once all its files are there, the target turns to them whole, within seconds.</div>
			<div className="doc-auth-field-label">The build</div>
			<div className="doc-console-list remote-deploy-tight remote-deploy-pick-list">
				{builtList.length === 0 ? <div className="doc-console-list-empty">{buildRead.state === 'loading' ? 'Reading its builds' : 'Nothing of it was built yet.'}</div> : null}
				{builtList.map((build, index) => (
					<PickRow
						key={build.buildId} name="remote-deploy-place-build" value={build.buildId} isChosen={buildChosenId === build.buildId} onChoose={() => buildIdSet(build.buildId)}
						main={`${index === 0 ? 'The latest one that was built' : 'An older build'} · ${timeShort(build.timeEnded || build.timeCreated)}`}
						sub={`${buildVersionText(build.source, { isShort: true })}${build.result ? ` · ${countText(build.result.fileCount, 'file', 'files')} · ${sizeText(build.result.size)}` : ''}${build.noteList?.length ? ` · ${countText(build.noteList.length, 'note', 'notes')}` : ''}`}
					/>
				))}
			</div>
			<div className="doc-auth-field-label">The target</div>
			<div className="doc-console-list remote-deploy-tight remote-deploy-pick-list is-long">
				{targetList.length === 0 ? <div className="doc-console-list-empty">The account has no target yet.</div> : null}
				{targetList.map((one) => (
					<PickRow
						key={one.targetId} name="remote-deploy-place-target" value={one.targetId} isChosen={targetId === one.targetId} onChoose={() => targetIdSet(one.targetId)}
						reason={one.product ? `It is made for the product ${one.product.name}: the product is placed there, never one deployment` : store.targetBusyReasonGet(one)}
						main={one.name}
						sub={one.product ? `a target of the product ${one.product.name}` : one.release ? `shows ${one.release.deploymentName} now: ${one.release.buildId === buildChosenId ? 'this build' : 'it is replaced'}` : 'shows nothing'}
					/>
				))}
			</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" title="A new target, made at once with an address of its own, and chosen here" onClick={() => void targetMake()}><Plus size={12} aria-hidden="true" /><span>New target</span></button>
			</div>
			<div className="doc-auth-note">Who sees it there is who sees the deployment: {store.audienceLabelGet(deployment.access?.view?.audience)}.</div>
			<div className="doc-auth-message" data-error={state.message ? '' : undefined}>{state.message}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="button" className="doc-button" data-primary disabled={Boolean(reason) || state.isBusy} title={reason || 'Place the build at the target'} onClick={() => void place()}>{state.isBusy ? 'Starting' : 'Place'}</button>
			</div>
		</div>
	);
});

// a name below an attached domain, for a target or for an endpoint of the backend itself.
// dialog: { endpoint: { kind: 'target', targetId } | { kind: 'system', endpointId }, label }
const AddressAddForm = observer(function AddressAddForm({ store, dialog }) {
	const { domainNameList } = store;
	const [typed, typedSet] = useState('');
	const [domainName, domainNameSet] = useState(domainNameList[0] ?? '');
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	const host = hostBuild(typed, domainName);
	const problem = typed.trim() ? hostProblemGet(host, domainNameList) : '';
	const isSystem = dialog.endpoint.kind === 'system';
	const reason = !typed.trim() ? 'Type a name first' : problem;
	const give = async (event) => {
		event.preventDefault();
		if (reason || state.isBusy) return;
		stateSet({ isBusy: true, message: '' });
		const result = await store.addressCreate(host, dialog.endpoint);
		if (result.code !== 0) stateSet({ isBusy: false, message: result.message });
		else store.dialogClose();
	};
	return (
		<form className="doc-auth-form" onSubmit={give}>
			<div className="doc-console-wrap">A name of a domain for <b>{dialog.label}</b>, beside its generated address.</div>
			<label className="doc-auth-field">
				<span className="doc-auth-field-label">Name</span>
				<input className="doc-auth-input" autoFocus value={typed} placeholder="docs" spellCheck={false} autoComplete="off" onChange={(event) => { typedSet(event.target.value); stateSet({ isBusy: false, message: '' }); }} />
			</label>
			{domainNameList.length > 1 ? (
				<div className="doc-auth-field">
					<span className="doc-auth-field-label">Below</span>
					<SegmentedControl
						data={{ valueSelected: domainName, segList: domainNameList.map((name) => ({ value: name, label: name })) }}
						config={{ widthModeSegment: 'auto' }}
						onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') domainNameSet(eventData.valueSelected); }}
					/>
				</div>
			) : null}
			<div className="doc-auth-note remote-deploy-says">
				{host && !problem ? <>It is then reached at <b>https://{host}/</b>.</> : `A name below ${domainNameList.join(', ')}: "docs" is docs.${domainName}.`}
			</div>
			<div className="doc-auth-note">{isSystem ? 'It changes where every account finds the backend, so it asks for the role of the system, and is placed by an action.' : 'It is the account\'s own, and holds within seconds.'}</div>
			<div className="doc-auth-message" data-error={state.message || problem ? '' : undefined}>{state.message || problem}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="submit" className="doc-button" data-primary disabled={Boolean(reason) || state.isBusy} title={reason || 'Give it this name'}>{state.isBusy ? 'Working' : 'Give the address'}</button>
			</div>
		</form>
	);
});

function DomainAttachForm({ store }) {
	return (
		<FieldForm
			label="Domain" placeholder="example.dev" actionLabel="Attach" onCancel={store.dialogClose}
			note="It must be known to the platform the backend runs on first: registered or delegated there. Attaching it makes every name below it usable, once, for every account."
			onSubmit={async (typed) => {
				const name = typed.toLowerCase();
				const problem = domainNameProblemGet(name);
				if (problem) return { code: -1, message: problem };
				const result = await store.domainAttach(name);
				if (result.code === 0) store.dialogClose();
				return result;
			}}
		/>
	);
}

// who saw a deployment, the latest change first: the audience, when (with its zone) and who set it
const ViewHistory = observer(function ViewHistory({ store, dialog }) {
	const deployment = store.deploymentGet(dialog.deploymentId);
	if (!deployment) return <div className="doc-note" data-error>The deployment is gone meanwhile.</div>;
	return (
		<div className="doc-auth-form">
			<div className="doc-console-wrap">Who saw <b>{deployment.name}</b>, the latest change first. A change turned every visitor let in before it away.</div>
			<HistoryList store={store} historyList={deployment.access?.viewHistory} itemRender={(one) => <span className="doc-console-cell-main">{store.audienceLabelGet(one.audience)}</span>} />
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Close</button>
			</div>
		</div>
	);
});

// the states a thing went through (a release, a domain), the latest first.
// dialog: { what, historyList, toneById }
function StatusHistory({ store, dialog }) {
	return (
		<div className="doc-auth-form">
			<div className="doc-console-wrap">How <b>{dialog.what}</b> went, the latest first.</div>
			<HistoryList store={store} historyList={dialog.historyList} itemRender={(one) => <StatusBadge status={one.status} tone={dialog.toneById?.[one.status] ?? BUILD_STATE_BY_ID[one.status]?.tone ?? 'plain'} />} />
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Close</button>
			</div>
		</div>
	);
}

// ------------------------------------------------------------------------ a product
//
// What changes a product, each opened from the thing it changes. Every one gives the service the
// whole of one aspect (its permission, its parts, its entry, its ways in), and says a refusal in
// the dialog. What is picked is read from the check of the product: the roles the sign-up
// policies of the backend give, the portals of its entry part, the policies there are.

function ProductSaysForm({ store, dialog }) {
	return (
		<FieldForm
			label="What it says" valueStart={dialog.says} actionLabel="Save" isEmptyOk onCancel={store.dialogClose}
			note="One line that says what the product is. Its ways in say it below its name, to a person who is not signed in yet."
			onSubmit={async (says) => {
				const result = await store.productMetaSet(dialog.productId, { says });
				if (result.code === 0) store.dialogClose();
				return result;
			}}
		/>
	);
}

// the permission of a product: the one role an account holds to be let in. Picked among the roles
// the sign-up policies of the backend give; typed only where the backend says no policy
const ProductPermissionForm = observer(function ProductPermissionForm({ store, dialog }) {
	const product = store.productGet(dialog.productId);
	const read = store.productCheckGet(dialog.productId);
	const roleNow = product?.permission?.role ?? '';
	const [role, roleSet] = useState(roleNow);
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	if (!product) return <div className="doc-note" data-error>The product is gone meanwhile.</div>;
	const listedList = roleChoiceListBuild(read.check);
	// the role it names now stays a choice when no policy gives it (typed before, or its policy is gone)
	const choiceList = roleNow && !listedList.some((one) => one.role === roleNow) ? [{ role: roleNow, policyNameList: [] }, ...listedList] : listedList;
	const isRead = Boolean(read.check);
	const isTyped = isRead && listedList.length === 0;
	const roleNext = role.trim();
	const reason = store.productChangeReasonGet() || (!isRead ? (read.state === 'error' ? 'The roles could not be read' : 'Reading the roles the sign-up policies give')
		: roleNext === roleNow ? 'It is what the product names now'
			: /\s/.test(roleNext) ? 'A role is one word' : '');
	const set = async (event) => {
		event.preventDefault();
		if (reason || state.isBusy) return;
		stateSet({ isBusy: true, message: '' });
		const result = await store.productPermissionSet(product, roleNext, { isQuiet: true });
		if (result.code !== 0) stateSet({ isBusy: false, message: result.message });
		else store.dialogClose();
	};
	return (
		<form className="doc-auth-form" onSubmit={set}>
			<div className="doc-console-wrap">Who is let in to <b>{product.name}</b>: an account that holds one role. No list of people is kept here: a role is given by a sign-up policy to who registers at a way in, or by an account admin.</div>
			{read.state === 'error' && !isRead ? <div className="doc-note" data-error>The roles could not be read: {read.message}</div> : null}
			{!isRead && read.state !== 'error' ? <div className="doc-status">Reading the roles the sign-up policies give</div> : null}
			{isTyped ? (
				<>
					<label className="doc-auth-field">
						<span className="doc-auth-field-label">Role</span>
						<input className="doc-auth-input" autoFocus value={role} placeholder="product-example" spellCheck={false} autoComplete="off" onChange={(event) => { roleSet(event.target.value); stateSet({ isBusy: false, message: '' }); }} />
					</label>
					<div className="doc-auth-note">The backend says no named sign-up policy, so no role is listed: type the name of a role accounts hold. An account admin gives it. Empty: nobody but the owner is let in.</div>
				</>
			) : null}
			{isRead && !isTyped ? (
				<div className="doc-console-list remote-deploy-tight remote-deploy-pick-list is-long">
					<PickRow name="remote-deploy-product-role" value="" isChosen={role === ''} onChoose={() => roleSet('')} main="No role" sub="nobody but the account that holds the product is let in" />
					{choiceList.map((one) => (
						<PickRow
							key={one.role} name="remote-deploy-product-role" value={one.role} isChosen={role === one.role} onChoose={() => roleSet(one.role)} main={one.role}
							sub={one.policyNameList.length ? `given by the sign-up ${one.policyNameList.length === 1 ? 'policy' : 'policies'} ${one.policyNameList.join(', ')}` : 'no sign-up policy gives it: an account admin does'}
						/>
					))}
				</div>
			) : null}
			<div className="doc-auth-note">It holds at every target of the product within seconds, and whoever was let in before is asked again.</div>
			<div className="doc-auth-message" data-error={state.message ? '' : undefined}>{state.message}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="submit" className="doc-button" data-primary disabled={Boolean(reason) || state.isBusy} title={reason || 'An account that holds this role is let in'}>{state.isBusy ? 'Working' : 'Set'}</button>
			</div>
		</form>
	);
});

// the entry of a product: the portal of its entry part its bare address opens, picked among the
// portals the check of that part lists
const ProductEntryForm = observer(function ProductEntryForm({ store, dialog }) {
	const product = store.productGet(dialog.productId);
	const read = store.productCheckGet(dialog.productId);
	const portalNow = product?.entry?.portalId ?? '';
	const [portalId, portalIdSet] = useState(portalNow);
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	if (!product) return <div className="doc-note" data-error>The product is gone meanwhile.</div>;
	const isRead = Boolean(read.check);
	const portalList = read.check?.portalList ?? [];
	const partEntry = product.partList.find((part) => part.isEntry);
	// the portal it names now stays a choice when the entry part lists it no more
	const isUnknown = isRead && Boolean(portalNow) && !portalList.some((one) => one.portalId === portalNow);
	const notChecked = (read.check?.problemList ?? []).find((problem) => problem.kind === 'entryNotChecked')?.message ?? '';
	const reason = store.productChangeReasonGet()
		|| (!isRead ? (read.state === 'error' ? 'The portals could not be read' : 'Reading the portals of the entry part') : portalId === portalNow ? 'It is what its address opens now' : '');
	const set = async () => {
		stateSet({ isBusy: true, message: '' });
		const result = await store.productEntrySet(product, portalId, { isQuiet: true });
		if (result.code !== 0) stateSet({ isBusy: false, message: result.message });
		else store.dialogClose();
	};
	return (
		<div className="doc-auth-form">
			<div className="doc-console-wrap">What the address of <b>{product.name}</b> opens once a person is let in: a portal of its entry part{partEntry ? <> (<b>{partEntry.deploymentName}</b>, at /)</> : null}.</div>
			{read.state === 'error' && !isRead ? <div className="doc-note" data-error>The portals could not be read: {read.message}</div> : null}
			{notChecked ? <div className="doc-note" data-error>{notChecked}</div> : null}
			{!isRead && read.state !== 'error' ? <div className="doc-status">Reading the portals of the entry part</div> : null}
			{isRead ? (
				<div className="doc-console-list remote-deploy-tight remote-deploy-pick-list is-long">
					<PickRow name="remote-deploy-product-entry" value="" isChosen={portalId === ''} onChoose={() => portalIdSet('')} main="What its build opens" sub="the entry part as its deployment says: its documents, or the portal its build names" />
					{isUnknown ? <PickRow name="remote-deploy-product-entry" value={portalNow} isChosen={portalId === portalNow} onChoose={() => portalIdSet(portalNow)} main={portalNow} sub="the entry part lists no such portal now: the page opens what its build opens" /> : null}
					{portalList.map((one) => (
						<PickRow key={one.portalId} name="remote-deploy-product-entry" value={one.portalId} isChosen={portalId === one.portalId} onChoose={() => portalIdSet(one.portalId)} main={one.label || one.portalId} sub={portalOfText(one)} />
					))}
				</div>
			) : null}
			<div className="doc-auth-note">It holds at once, without a build: the bare address of a target leads there. An address that names a document or a portal still opens that.</div>
			<div className="doc-auth-message" data-error={state.message ? '' : undefined}>{state.message}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="button" className="doc-button" data-primary disabled={Boolean(reason) || state.isBusy} title={reason || 'The address of the product opens this'} onClick={() => void set()}>{state.isBusy ? 'Working' : 'Set'}</button>
			</div>
		</div>
	);
});

// one part of a product changed: the deployment it is, and its path (/ for the entry part, else
// one word below the address). dialog: { productId, path }: the part by the path it has now
const ProductPartForm = observer(function ProductPartForm({ store, dialog }) {
	const product = store.productGet(dialog.productId);
	// the part as it was when the dialog opened: once it is changed, the product has it at another path
	const partRef = useRef(null);
	partRef.current = product?.partList.find((one) => one.path === dialog.path) ?? partRef.current;
	const partNow = partRef.current;
	const [deploymentId, deploymentIdSet] = useState(partNow?.deploymentId ?? '');
	const [isEntry, isEntrySet] = useState(dialog.path === '');
	const [word, wordSet] = useState(dialog.path || '');
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	if (!product || !partNow) return <div className="doc-note" data-error>The part is gone meanwhile.</div>;
	const pathNext = isEntry ? '' : word.trim();
	// one part is the entry: while another one is at /, this one is not put there
	const entryOther = product.partList.find((one) => one.isEntry && one.path !== dialog.path);
	// not said while the change is sent: the product read back has the part at its new path already
	const problem = state.isBusy || (!isEntry && !pathNext) ? '' : partPathProblemGet(pathNext, product, dialog.path);
	const reason = store.productChangeReasonGet() || (!isEntry && !pathNext ? 'Type the word of its path first'
		: problem || (pathNext === dialog.path && deploymentId === partNow.deploymentId ? 'Nothing of it is changed' : ''));
	const urlBase = store.targetListOfProduct(product.productId)[0]?.url ?? '';
	const set = async (event) => {
		event.preventDefault();
		if (reason || state.isBusy) return;
		stateSet({ isBusy: true, message: '' });
		const result = await store.productPartSet(product, partListSet(product.partList, dialog.path, { path: pathNext, deploymentId }), { isQuiet: true });
		if (result.code !== 0) stateSet({ isBusy: false, message: result.message });
		else store.dialogClose();
	};
	return (
		<form className="doc-auth-form" onSubmit={set}>
			<div className="doc-auth-field-label">The deployment it is</div>
			<div className="doc-console-list remote-deploy-tight remote-deploy-pick-list">
				{store.deploymentList.map((one) => (
					<PickRow
						key={one.deploymentId} name="remote-deploy-part-deployment" value={one.deploymentId} isChosen={deploymentId === one.deploymentId} onChoose={() => deploymentIdSet(one.deploymentId)}
						main={one.name} sub={`${one.source?.workspaceName ?? ''} under ${one.environmentName ?? ''}${one.buildReady ? '' : ' · not built yet'}`}
					/>
				))}
			</div>
			<div className="doc-auth-field-label">Where it is shown</div>
			<div className="doc-console-list remote-deploy-tight remote-deploy-natural">
				<PickRow
					name="remote-deploy-part-path" value="entry" isChosen={isEntry} onChoose={() => isEntrySet(true)} main="At /, the entry part" sub="what the address of the product opens"
					reason={entryOther ? `${entryOther.deploymentName} is at /: one part is the entry. Move that one first` : ''}
				/>
				<PickRow name="remote-deploy-part-path" value="below" isChosen={!isEntry} onChoose={() => isEntrySet(false)} main="Below the address" sub="at a path of its own: one word" />
			</div>
			<label className="doc-auth-field" data-muted={isEntry ? '' : undefined}>
				<span className="doc-auth-field-label">Path</span>
				<input
					className="doc-auth-input" value={isEntry ? '' : word} disabled={isEntry} placeholder={isEntry ? '/' : 'guide'} spellCheck={false} autoComplete="off"
					title={isEntry ? 'The entry part is at /: it has no word' : 'One word of the address: lower case letters, digits and "-"'}
					onChange={(event) => { wordSet(event.target.value.toLowerCase()); stateSet({ isBusy: false, message: '' }); }}
				/>
			</label>
			<div className="doc-auth-note remote-deploy-says">
				{urlBase ? <>It is then shown at <b>{gateAddressGet(urlBase, pathNext)}{pathNext ? '/' : ''}</b>, with the next release: Place.</> : 'It shows with the next release: Place.'}
			</div>
			<div className="doc-auth-message" data-error={state.message || problem ? '' : undefined}>{state.message || problem}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="submit" className="doc-button" data-primary disabled={Boolean(reason) || state.isBusy} title={reason || 'Change the part'}>{state.isBusy ? 'Working' : 'Set'}</button>
			</div>
		</form>
	);
});

// one way in of a product changed: its word in the address, what the page says there, what its
// form opens with, the sign-up policy a person registers under there (picked among those the
// backend says), and whether it is the default. dialog: { productId, key }: the way in by its word
const ProductGateForm = observer(function ProductGateForm({ store, dialog }) {
	const product = store.productGet(dialog.productId);
	// the way in as it was when the dialog opened: once it is changed, the product may have it by another word
	const gateRef = useRef(null);
	gateRef.current = product?.gateList.find((one) => one.key === dialog.key) ?? gateRef.current;
	const gateNow = gateRef.current;
	const read = store.productCheckGet(dialog.productId);
	const [key, keySet] = useState(gateNow?.key ?? '');
	const [title, titleSet] = useState(gateNow?.title ?? '');
	const [says, saysSet] = useState(gateNow?.says ?? '');
	const [intent, intentSet] = useState(gateNow?.intent ?? 'signIn');
	const [policy, policySet] = useState(gateNow?.policy ?? '');
	const [isDefault, isDefaultSet] = useState(Boolean(gateNow?.isDefault));
	const [state, stateSet] = useState({ isBusy: false, message: '' });
	if (!product || !gateNow) return <div className="doc-note" data-error>The way in is gone meanwhile.</div>;
	const role = product.permission?.role ?? '';
	const policyList = read.check?.policyList ?? [];
	// the policy it names now stays a choice when the backend has it no more
	const isPolicyUnknown = Boolean(read.check) && Boolean(policy) && !policyList.some((one) => one.name === policy);
	const keyNext = key.trim();
	// not said while the change is sent: the product read back has the way in by its new word already
	const problem = keyNext && !state.isBusy ? gateKeyProblemGet(keyNext, product, dialog.key) : '';
	const reason = store.productChangeReasonGet() || (!keyNext ? 'Type its word first' : problem);
	const defaultReason = gateNow.isDefault ? (product.gateList.length === 1 ? 'The only way in is the default' : 'It is the default: make another way in the default instead') : '';
	const urlBase = store.targetListOfProduct(product.productId)[0]?.url ?? '';
	const clear = () => stateSet({ isBusy: false, message: '' });
	const set = async (event) => {
		event.preventDefault();
		if (reason || state.isBusy) return;
		stateSet({ isBusy: true, message: '' });
		const result = await store.productGateSet(product, gateListSet(product.gateList, dialog.key, { key: keyNext, title: title.trim(), says: says.trim(), intent, policy, isDefault }), { isQuiet: true });
		if (result.code !== 0) stateSet({ isBusy: false, message: result.message });
		else store.dialogClose();
	};
	return (
		<form className="doc-auth-form" onSubmit={set}>
			<label className="doc-auth-field">
				<span className="doc-auth-field-label">Word</span>
				<input className="doc-auth-input" autoFocus value={key} placeholder="join" spellCheck={false} autoComplete="off" title="Its word in the address: lower case letters, digits and &quot;-&quot;" onChange={(event) => { keySet(event.target.value.toLowerCase()); clear(); }} />
			</label>
			<div className="doc-auth-note">
				{urlBase && keyNext && !problem ? <>It is opened at <b>{gateAddressGet(urlBase, keyNext)}</b>.</> : 'Its word stands in its address, below the address of every target of the product.'}
			</div>
			<label className="doc-auth-field">
				<span className="doc-auth-field-label">Title</span>
				<input className="doc-auth-input" value={title} placeholder={product.name} spellCheck={false} autoComplete="off" title="What the page says above its form. Empty: the name of the product" onChange={(event) => { titleSet(event.target.value); clear(); }} />
			</label>
			<label className="doc-auth-field">
				<span className="doc-auth-field-label">Line</span>
				<input className="doc-auth-input" value={says} placeholder={product.says || 'what the product is, in one line'} spellCheck={false} autoComplete="off" title="The line below its title. Empty: what the product says" onChange={(event) => { saysSet(event.target.value); clear(); }} />
			</label>
			<div className="doc-auth-field">
				<span className="doc-auth-field-label">Opens with</span>
				<SegmentedControl
					data={{ valueSelected: intent, segList: GATE_INTENT_LIST.map((one) => ({ value: one.id, label: one.label })) }}
					config={{ widthModeSegment: 'auto' }}
					onEvent={(eventType, eventData) => { if (eventType === 'valueSelectedChange') intentSet(eventData.valueSelected); }}
				/>
			</div>
			<div className="doc-auth-field-label">A person registers there under</div>
			<div className="doc-console-list remote-deploy-tight remote-deploy-pick-list is-long">
				<PickRow name="remote-deploy-gate-policy" value="" isChosen={policy === ''} onChoose={() => policySet('')} main="No sign-up policy" sub="nobody registers here: it signs in, and an account without the role is told so" />
				{isPolicyUnknown ? <PickRow name="remote-deploy-gate-policy" value={policy} isChosen onChoose={() => policySet(policy)} main={policy} sub="the backend has no such policy now: nobody registers here" /> : null}
				{policyList.map((one) => (
					<PickRow
						key={one.name} name="remote-deploy-gate-policy" value={one.name} isChosen={policy === one.name} onChoose={() => policySet(one.name)} main={one.name}
						sub={role && !one.isRoleGiven ? `it does not give the role ${role}: who registers there is not let in` : policyText(one)}
					/>
				))}
				{read.check && policyList.length === 0 && !isPolicyUnknown ? <div className="doc-console-list-empty">The backend says no named sign-up policy.</div> : null}
				{!read.check ? <div className="doc-console-list-empty">{read.state === 'error' ? `The policies could not be read: ${read.message}` : 'Reading the sign-up policies of the backend'}</div> : null}
			</div>
			<label className="remote-deploy-check" title={defaultReason || 'Where a visitor without a cookie is sent'}>
				<input type="checkbox" checked={isDefault} disabled={Boolean(defaultReason)} onChange={(event) => isDefaultSet(event.target.checked)} />
				<span>The default way in: where a visitor who is not let in yet is sent</span>
			</label>
			<div className="doc-auth-message" data-error={state.message || problem ? '' : undefined}>{state.message || problem}</div>
			<div className="doc-auth-button-row">
				<button type="button" className="doc-button" onClick={store.dialogClose}>Cancel</button>
				<button type="submit" className="doc-button" data-primary disabled={Boolean(reason) || state.isBusy} title={reason || 'Change the way in: the targets of the product answer it within seconds'}>{state.isBusy ? 'Working' : 'Set'}</button>
			</div>
		</form>
	);
});
