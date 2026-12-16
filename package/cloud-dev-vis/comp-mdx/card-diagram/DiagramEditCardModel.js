import { lineTypeList, markerTypeList, endpointIsDangling } from './DiagramERData.js';
import { cardSchemaGet, cardRowAnchorBuild, fieldValuesOf, fieldValueLabelsOf, nodePropertyListGet } from './TableCardSchema.js';
import { cardRowDisplayIdListOf, CARD_VIEW_MODE_LABEL, cardViewLabelOf, cardViewListGet, cardViewSourceOf, cardViewSwitcherIsShown, cardFooterIsShown, cardFooterTextOf } from './TableCardData.js';
import { strokeDashList } from './DiagramEditStore.js';
import { LINE_STROKE_SWATCH_LIST, nodeStyleKeyListOf, nodeStyleLabelOf, nodeStyleSwatchListOf } from './DiagramNodeStyle.js';
import { nodeSizeModeListOf, nodeSizeModeOf } from './DiagramNodeResize.js';
import { DEPTH_MOVE_LABEL, DEPTH_MOVE_LIST } from './DiagramDepth.js';
import { cardTabList, tabPathGet, pathLabelListGet, rowNameGet, selectionPathBuild } from './DiagramEditPath.js';
import { routeAnchorPointGet, routeDirectionFacingList, routeEndPointGet, routeResolve, routeTypeHasAnchors, routeTypeIsBezier, ROUTE_DIRECTION_LIST } from './DiagramRoute.js';
import { HANDLE_DIRECTION_LABEL, HANDLE_DIRECTION_LIST, HANDLE_SIDE_LABEL, HANDLE_OFFSET_STEP } from './DiagramNodeHandle.js';
import { CONTAIN_FOOTER_MODE_LABEL, CONTAIN_FOOTER_MODE_LIST } from './DiagramContainFooter.js';
import { CARD_COMP_TYPE } from './CardCompData.js';
import { cardCompHoldOf } from './CardCompAssetHome.js';
import { nodeWordsOf } from './DiagramRemove.js';
import { GROUP_NAME_DEFAULT, groupNameOf } from './GroupCard.jsx';
import { ALIGN_LABEL, ALIGN_LIST, DISTRIBUTE_LABEL, DISTRIBUTE_LIST, SELECT_GESTURE_LIST, arrangeReasonGet, selectTargetOfKey } from './DiagramSelect.js';

// The content of the edit card for the current path (DiagramEditCard.jsx),
// as data. The card renders it with the host's PropEditor, or with a plain
// form without one. Everything is read off the store's display
// (DiagramEditPath.js): the tabs and where each leads, the segments of the
// path bar, and the view of the active tab: the detail of one thing, or the
// list of a collection.
//
//   model      { title, kindLabel, tabList, tabId, segmentList, view }
//   tab        { id, label, isDisabled, disabledReason, path, open() }
//              a tab is a mode of the thing (card-diagram-impl.md#object-first-then-its-mode); open() is
//              what a click does: a tab of the path leaves any mode of a feature and goes to its path, a
//              tab of a feature (session.cardTabListGet: the reference points of a member) enters its mode
//   segment    { name, path }                                  the path bar
//              a segment or an item of a card that is not of the path (a feature's own: a mode of a
//              thing) says open() in the place of path: what a click on it does
//   view       { type: 'detail', sectionList }
//              { type: 'list', id, label, itemList, isReorderable, reorderReason,
//                move(indexFrom, indexTo), remove(id), add?, actionList?, note, sectionList }
//              itemOut?: { label }: an item is taken out of the list by remove(id), never removed from
//                the diagram (the things selected at once), with its own button in the place of the
//                drag handle and the remove button
//   item       { id, name, badge?, sub?, isSelected, path, isRemovable, removeReason }
//   section    { id, label, propertyList, actionList, note? }
//   property   { id, label, kind: text | enum | bool | number | color, value,
//                values?, valueLabels?, isSearchable?, isMultiline?, isReadOnly?, placeholder?,
//                min?, max?, step?, set(value, { groupKey }?) -> boolean }
//              a color: swatchList [{ value, label, css, edgeCss? }], isDefaultOffered?, defaultLabel?,
//                isNoneOffered? (DiagramColorValue.jsx); set takes the groupKey of a picker's drag
//   action     { id, label, kind?: 'danger', isDisabled?, reason?, act() }
//
// In a draft whose structure is given (store.isStructureFixed: a scene edited in place) the card
// is of values alone (cardModelFixedBuild): no tabs, no path, the values of what is focused that
// may change, and for a line where it runs and its removal; null when it has nothing to offer,
// and no card is shown.
const lineTypeLabels = { smoothstep: 'Right-angled', step: 'Right-angled, sharp', bezier: 'Curve', straight: 'Straight', polyline: 'Polyline' };
const directionLabels = { auto: 'Auto', 'x+': 'Right (x+)', 'x-': 'Left (x-)', 'y+': 'Down (y+)', 'y-': 'Up (y-)' };
const endHandleVectorSize = 60;
const markerLabels = { none: 'None', arrow: 'Arrow', arrowClosed: 'Filled arrow' };

// the card of the diagram itself, when nothing is selected (in the panel under the canvas): where the
// data of its cards lies (card-diagram-impl.md#cards-in-asset-items). The diagram says where the data
// of a new card goes (cardData: asset, the default, | inline); its host says whether the diagram has a
// items for its cards (the home), and why not. null where there is nothing to change
export function diagramCardModelBuild(editor) {
	const { store } = editor;
	if (store.kind !== 'diagram' || store.isStructureFixed) return null;
	const change = operation => { let result = false; editor.change(() => { result = operation(); }); return result; };
	const home = store.assetHome ?? null;
	const countByHold = { inline: 0, pending: 0, managed: 0, link: 0 };
	for (const node of store.nodes) {
		if (node.renderer?.type === CARD_COMP_TYPE && node.data?.comp) countByHold[cardCompHoldOf(node.data, home)] += 1;
	}
	const countText = [
		countByHold.managed ? `${countByHold.managed} in items it manages` : '',
		countByHold.pending ? `${countByHold.pending} to become items on Save` : '',
		countByHold.inline ? `${countByHold.inline} written in the diagram` : '',
		countByHold.link ? `${countByHold.link} showing items kept elsewhere (links)` : '',
	].filter(Boolean).join(', ');
	const isAvailable = Boolean(home?.isAvailable);
	const where = !home ? 'Its host keeps no asset items for its cards: every card holds its data in the diagram.'
		: isAvailable ? `Kept in the asset item ${home.itemIdOwn}, which manages the items of its cards (each names it as its manager).`
		: home.reason;
	return {
		title: 'This diagram', kindLabel: 'Diagram', tabList: [], tabId: null, segmentList: [],
		view: { type: 'detail', sectionList: [{
			id: 'diagram-card-data', label: 'The data of its cards',
			note: `${where}${countText ? ` Its cards of components: ${countText}.` : ''}`,
			// a host keeping no asset items (no home) offers no choice: the note says where they are
			propertyList: home ? [{
				id: 'card-data', label: 'A new card keeps its data', kind: 'enum', value: store.cardDataMode,
				values: ['asset', 'inline'],
				valueLabels: { asset: isAvailable ? 'In an asset item' : 'In an asset item (not here)', inline: 'In the diagram' },
				set: value => change(() => store.cardDataModeSet(value)),
			}] : [],
			actionList: [],
		}, selectSectionBuild(editor, change)] },
	};
}

// how the diagram is selected (DiagramSelect.js: select of the diagram), in its own card: how many
// things at once, which gestures reach a node and a line.
// Written in the diagram as short as it says; what a host decides over it is said, its controls greyed
const SELECT_COUNT_LABEL = { none: 'None', one: 'One', many: 'Many' };
const SELECT_GESTURES_LABEL = { all: 'Every way', click: 'Click alone', none: 'Never' };
const SELECT_GESTURES_DEFAULT = { node: 'all', line: 'click' };
function selectSectionBuild(editor, change) {
	const { store } = editor;
	const data = store.selectData;
	const host = store.selectPolicyHost ?? {};
	const presetOf = (list) => {
		if (!list) return null;
		if (list.length === SELECT_GESTURE_LIST.length) return 'all';
		if (list.length === 0) return 'none';
		return list.length === 1 && list[0] === 'click' ? 'click' : `as:${list.join(',')}`;
	};
	const listOfPreset = preset => (preset === 'all' ? [...SELECT_GESTURE_LIST] : preset === 'none' ? [] : preset === 'click' ? ['click'] : preset.slice(3).split(','));
	const hostReason = key => (host[key] !== undefined ? 'Its host decides this here.' : '');
	const count = data.count ?? 'many';
	const countValues = ['none', 'one', 'many', ...(typeof count === 'number' ? [count] : [])];
	const propertyList = [{
		id: 'select-count', label: 'At once', kind: 'enum', value: count, values: countValues,
		valueLabels: { ...SELECT_COUNT_LABEL, ...(typeof count === 'number' ? { [count]: `At most ${count} at once` } : {}) }, isReadOnly: Boolean(hostReason('count')),
		set: value => change(() => store.selectDataSet({ count: value === 'many' ? undefined : value })),
	}];
	for (const kind of ['node', 'line']) {
		const preset = presetOf(data[kind]) ?? SELECT_GESTURES_DEFAULT[kind];
		const values = ['all', 'click', 'none', ...(preset.startsWith('as:') ? [preset] : [])];
		propertyList.push({
			id: `select-${kind}`, label: kind === 'node' ? 'Nodes' : 'Lines', kind: 'enum', value: preset, values,
			valueLabels: { ...SELECT_GESTURES_LABEL, ...(preset.startsWith('as:') ? { [preset]: `As written: ${preset.slice(3).split(',').join(', ')}` } : {}) }, isReadOnly: Boolean(hostReason(kind)),
			set: value => change(() => store.selectDataSet({ [kind]: value === SELECT_GESTURES_DEFAULT[kind] ? undefined : listOfPreset(value) })),
		});
	}
	const isHostSaying = Object.keys(host).length > 0;
	return {
		id: 'diagram-select', label: 'Selecting',
		note: `What may be selected while editing, and how many at once. Every way: a click; Shift or Ctrl/⌘ + click adds or takes out; Shift + click a range in a tree; a box (Shift + drag on the empty canvas). How a drag works there is each author's own setting (DiagramCanvasDrag, DiagramBoxLeftToRight, DiagramBoxRightToLeft).${isHostSaying ? ' Its host decides some of this here (greyed).' : ''}`,
		propertyList, actionList: [],
	};
}

// the card of many things selected at once (the path root selection, card-diagram-impl.md#selecting-many):
// the list of them (a click selects one alone, its button takes it out), and what is done to all of
// them together: lining up and spreading, their style, their depth, taking them away
export function selectionCardModelBuild(editor) {
	const { store } = editor;
	const keyList = store.display?.keyList ?? [];
	const change = operation => { let result = false; editor.change(() => { result = operation(); }); return result; };
	const nodeList = [];
	const connectionList = [];
	for (const key of keyList) {
		const target = selectTargetOfKey(key);
		if (target?.kind === 'node') { const node = store.nodeGet(target.nodeId); if (node) nodeList.push(node); }
		else if (target?.kind === 'line') { const connection = store.connectionGet(target.connectionId); if (connection) connectionList.push(connection); }
	}
	const kindWordOf = node => cardSchemaGet(node, store.registry)?.labelNode ?? store.registry?.kindByType[node.renderer?.type]?.label ?? node.renderer?.type ?? node.renderer?.component ?? 'Node';
	const itemList = keyList.map((key) => {
		const target = selectTargetOfKey(key);
		if (target?.kind === 'node') {
			const node = store.nodeGet(target.nodeId);
			return node ? { id: key, name: nodeWordsOf(node), badge: kindWordOf(node), path: [{ kind: 'node', id: node.id }], isSelected: false, isRemovable: true, removeReason: '' } : null;
		}
		const connection = target?.kind === 'line' ? store.connectionGet(target.connectionId) : null;
		return connection ? { id: key, name: connection.label?.text || connection.id, badge: 'Line', path: [{ kind: 'connection', id: connection.id }], isSelected: false, isRemovable: true, removeReason: '' } : null;
	}).filter(Boolean);
	const countText = [nodeList.length ? `${nodeList.length} ${nodeList.length === 1 ? 'node' : 'nodes'}` : '', connectionList.length ? `${connectionList.length} ${connectionList.length === 1 ? 'line' : 'lines'}` : ''].filter(Boolean).join(', ');
	const sectionList = [];
	// lining up and spreading: the nodes whose place may be written (editor.arrangeBoxListGet)
	const boxList = editor.arrangeBoxListGet?.() ?? [];
	if (nodeList.length >= 2) {
		const alignReason = arrangeReasonGet(boxList, 'align');
		const distributeReason = arrangeReasonGet(boxList, 'distribute');
		const leftOut = nodeList.length - boxList.length;
		sectionList.push({
			id: 'selection-arrange', label: 'Line up',
			note: leftOut ? `${leftOut} of them ${leftOut === 1 ? 'stays' : 'stay'} where ${leftOut === 1 ? 'it is' : 'they are'}: placed by a rule, held by a container, or locked in place.` : '',
			propertyList: [],
			actionList: [
				...ALIGN_LIST.map(how => ({ id: `align-${how}`, label: ALIGN_LABEL[how], isDisabled: Boolean(alignReason), reason: alignReason, act: () => editor.selectionArrange?.('align', how) })),
				...DISTRIBUTE_LIST.map(how => ({ id: `distribute-${how}`, label: DISTRIBUTE_LABEL[how], isDisabled: Boolean(distributeReason), reason: distributeReason, act: () => editor.selectionArrange?.('distribute', how) })),
			],
		});
	}
	// the keys of style every node selected draws, a value for all of them at once
	const styleKeyListOf = node => nodeStyleKeyListOf(store.registry?.kindByType[node.renderer?.type]);
	const styleKeyList = nodeList.length ? styleKeyListOf(nodeList[0]).filter(key => nodeList.every(node => styleKeyListOf(node).includes(key))) : [];
	if (styleKeyList.length) {
		const nodeIdList = nodeList.map(node => node.id);
		sectionList.push({
			id: 'style', label: 'Style', note: 'A color chosen is given to every node selected.',
			propertyList: styleKeyList.map((key) => {
				const valueList = [...new Set(nodeList.map(node => node.style?.[key] ?? ''))];
				return {
					id: `style-${key}`, label: valueList.length > 1 ? `${nodeStyleLabelOf(key)} (differs)` : nodeStyleLabelOf(key), kind: 'color', value: valueList.length > 1 ? '' : valueList[0],
					swatchList: nodeStyleSwatchListOf(key), isDefaultOffered: true, defaultLabel: `Default: the ${key === 'fill' ? 'fill' : 'edge'} of its kind`, isNoneOffered: true,
					set: (value, option) => change(() => store.nodeStyleSetMany(nodeIdList, key, value || undefined, option)),
				};
			}),
			actionList: [],
		});
	}
	// their depth, moved together, their order among themselves kept
	const depthTargetList = [...nodeList.map(node => ({ nodeId: node.id })), ...connectionList.map(connection => ({ connectionId: connection.id }))].filter(target => !store.depthRefuseReasonGet(target));
	if (depthTargetList.length) {
		sectionList.push({
			id: 'depth', label: 'Depth', note: 'They move together, their order among themselves kept.', propertyList: [],
			actionList: DEPTH_MOVE_LIST.map(how => ({ id: `depth-${how}`, label: DEPTH_MOVE_LABEL[how], act: () => editor.depthMoveMany?.(depthTargetList, how) })),
		});
	}
	const groupReason = store.groupCreateReasonGet?.(nodeList.map(node => node.id)) ?? 'This diagram has no groups.';
	sectionList.push({ id: 'selection-actions', label: '', propertyList: [], actionList: [
		{ id: 'selection-group', label: 'Group (Ctrl/⌘ + G)', isDisabled: Boolean(groupReason), reason: groupReason, act: () => { editor.groupNodeList?.(nodeList.map(node => node.id)); return true; } },
		{ id: 'selection-remove', label: `Delete ${keyList.length}`, kind: 'danger', act: () => editor.removeAsk?.() },
		{ id: 'selection-clear', label: 'Select none', act: () => { editor.clearSelection(); return true; } },
	] });
	return {
		title: `${keyList.length} selected`, kindLabel: countText || 'Selection', tabList: [], tabId: null, segmentList: [],
		view: {
			type: 'list', id: 'selection', label: 'Selected', itemList,
			isReorderable: false, reorderReason: '', move: () => false,
			itemOut: { label: 'Take out of the selection:' },
			remove: key => editor.selectToggle?.(key),
			note: 'Click one to select it alone. Shift or Ctrl/⌘ + click on the canvas adds or takes out.',
			sectionList,
		},
	};
}

export function cardModelBuild(editor) {
	const { store } = editor;
	const display = store.display;
	if (!display) return null;
	// many things at once: their own card; none where the structure is given (nothing of them changes)
	if (display.principal === 'selection') return store.isStructureFixed ? null : selectionCardModelBuild(editor);
	if (store.isStructureFixed) return cardModelFixedBuild(editor);
	const featureList = editor.featureList ?? [];
	const path = store.path;
	const change = operation => { let result = false; editor.change(() => { result = operation(); }); return result; };
	const positionGet = editor.handlePositionGet;
	const node = display.nodeId ? store.nodeGet(display.nodeId) : undefined;
	const connection = display.connectionId ? store.connectionGet(display.connectionId) : undefined;
	const schema = node ? cardSchemaGet(node, store.registry) : null;
	const nodeId = node?.id;
	const isGroup = Boolean(node && store.nodeIsGroup?.(nodeId));
	const title = isGroup ? groupNameOf(node).name : node ? String(node.data.name ?? node.data.label ?? nodeId) : connection?.label?.text ? `${connection.label.text} (${connection.id})` : String(connection?.id ?? '');
	const kindLabel = isGroup ? 'Group' : node ? schema?.labelNode ?? 'Node' : 'Line';

	// ---- the tabs and the path bar ----
	const labelByTab = {
		table: schema?.labelNode ?? (node ? 'Node' : 'Table'),
		row: schema?.labelRowPlural ?? 'Rows',
		column: schema?.labelFieldPlural ?? 'Columns',
		cell: 'Cell',
		line: node ? 'Lines' : 'Line',
	};
	labelByTab.handle = 'Handles';
	// the tabs of the path, those the thing can have: a node without rows has no tab of rows, columns
	// or cells, and a line by itself no tab of handles (one of a node). A click leaves any mode of a
	// feature first, so the tab shows what it says
	const featureModeLeave = () => featureList.forEach(session => session.modeLeave?.());
	// a group has neither lines nor handles: its card is its own tab
	const tabList = cardTabList.filter(id => (isGroup ? id === 'table' : id === 'handle' ? Boolean(node) : !node || schema || !['row', 'column', 'cell'].includes(id))).map(id => {
		const tabPath = tabPathGet(display, id);
		let reason = '';
		if (!tabPath) reason = display.principal === 'connection' ? 'The line is selected by itself; click a card for its tabs.' : 'Click a cell of the card, or pick a row and then one of its fields.';
		else if (['row', 'column', 'cell'].includes(id) && !schema) reason = 'This node has no rows or columns.';
		else if ((id === 'line' || id === 'handle') && store.kind !== 'diagram') reason = 'A standalone card has no lines.';
		return { id, label: labelByTab[id], isDisabled: Boolean(reason), disabledReason: reason, path: tabPath, open: () => { featureModeLeave(); editor.navigate(tabPath); } };
	});
	// the tabs features add for the thing: each a mode of the feature's own (the reference points of a
	// member of a parametric group), entered by its open()
	const featureTabList = node ? featureList.flatMap(session => session.cardTabListGet?.(display, editor) ?? []) : [];
	tabList.push(...featureTabList.map(tab => ({ id: tab.id, label: tab.label, isDisabled: Boolean(tab.isDisabled), disabledReason: tab.disabledReason ?? '', path: null, open: tab.open })));
	// a feature may answer the card of what is focused itself, while the thing is in a mode of the
	// feature's own (a session's cardModelGet), under the same tabs; its segments and items say what a
	// click on them opens (open)
	for (const session of featureList) {
		const own = session.cardModelGet?.(display, editor);
		if (own) return { ...own, tabList: own.tabList?.length ? own.tabList : tabList, tabId: featureTabList.find(tab => tab.isActive)?.id ?? own.tabId };
	}
	const segmentList = pathLabelListGet(path, store).map((name, index) => ({ name, path: path.slice(0, index + 1) }));
	const model = { title, kindLabel, tabList, tabId: display.tab, segmentList, view: { type: 'detail', sectionList: [] } };

	const propertyOf = (definition, item, setter) => ({
		// a value not written reads as its default where the definition says what that is (valueDefault)
		id: definition.id, label: definition.label, kind: definition.kind, value: item?.[definition.id] ?? definition.valueDefault ?? (definition.kind === 'bool' ? false : ''),
		values: fieldValuesOf(definition, item), valueLabels: fieldValueLabelsOf(definition, item), isSearchable: definition.isSearchable, isMultiline: definition.isMultiline,
		set: value => change(() => setter(definition.id, value)),
	});
	const sideLabelOf = side => side[0].toUpperCase() + side.slice(1);
	const handleSection = (target, label, isAllowed, sideList = ['left', 'right']) => {
		if (!isAllowed) return null;
		const handles = store.anchorHandleListGet(nodeId, target);
		const propertyList = sideList.map(side => ({
			id: `handle-${side}`, label: `${sideLabelOf(side)} handle`, kind: 'bool', value: handles.some(handle => handle.anchor.side === side),
			set: value => change(() => store.handleSideSet(nodeId, target, side, value, positionGet)),
		}));
		for (const handle of handles) {
			propertyList.push({
				id: `policy-${handle.id}`, label: `${sideLabelOf(handle.anchor.side)} accepts`, kind: 'enum', value: handle.attachPolicy ?? 'multiple',
				values: ['multiple', 'single'], valueLabels: { multiple: 'Many lines', single: 'One line' },
				set: value => change(() => store.handleAttachPolicySet(nodeId, handle.id, value)),
			});
		}
		return { id: `handles-${target.replace('/', '-')}`, label, propertyList, actionList: [] };
	};
	// the style of a node: a color per key its kind draws, the look of the kind when none is chosen
	const styleSectionOf = (id) => {
		const nodeStyled = store.nodeGet(id);
		const keyList = nodeStyleKeyListOf(store.registry?.kindByType[nodeStyled?.renderer?.type]);
		if (!keyList.length) return null;
		return { id: 'style', label: 'Style', propertyList: keyList.map(key => ({
			id: `style-${key}`, label: nodeStyleLabelOf(key), kind: 'color', value: nodeStyled.style?.[key] ?? '',
			swatchList: nodeStyleSwatchListOf(key), isDefaultOffered: true, defaultLabel: `Default: the ${key === 'fill' ? 'fill' : 'edge'} of its kind`, isNoneOffered: true,
			set: (value, option) => change(() => store.nodeStyleSet(id, key, value || undefined, option)),
		})), actionList: [] };
	};
	// how the node takes its box, for a kind with several size modes (DiagramNodeResize.js, in the
	// kind's words), and the axes its mode gives: the width, the height, or both
	const sizeSectionOf = (id) => {
		const nodeSized = store.nodeGet(id);
		const contract = store.registry?.kindByType[nodeSized?.renderer?.type]?.contract;
		const modeList = nodeSizeModeListOf(contract);
		if (modeList.length < 2) return null;
		const mode = modeList.find(item => item.id === nodeSizeModeOf(nodeSized)) ?? modeList[0];
		const propertyList = [{
			id: 'size-mode', label: 'Box', kind: 'enum', value: mode.id, values: modeList.map(item => item.id),
			valueLabels: Object.fromEntries(modeList.map(item => [item.id, item.label])),
			// the box as drawn (a group's place too: a box of its own starts where it stands)
			set: value => change(() => store.nodeSizeModeSet(id, value, { ...(editor.nodeSizeGet?.(id) ?? {}), ...(editor.nodePositionGet?.(id) ?? {}) })),
		}];
		for (const axis of mode.axisList) propertyList.push({
			id: `size-${axis}`, label: axis === 'width' ? 'Width' : 'Height', kind: 'number', value: nodeSized.size[axis], min: contract.sizeMin?.[axis] ?? 12, step: 1,
			set: value => change(() => store.nodeResize(id, { [axis]: Number(value), isMoved: false, axisList: [axis] })),
		});
		return { id: 'size', label: 'Size', propertyList, note: mode.note ?? '', actionList: [] };
	};
	// what a node or a line is drawn over and under (DiagramDepth.js): its depth as a number, and the
	// four moves, each greyed with why when the order alone says it has nothing to do. target:
	// { nodeId } or { connectionId }; null where a thing takes no depth (a standalone card, a draft
	// whose structure is given, a node pinned to the viewport)
	const depthSectionOf = (target) => {
		if (store.depthRefuseReasonGet(target)) return null;
		const groupKey = `depth:${target.nodeId !== undefined ? `node/${target.nodeId}` : `connection/${target.connectionId}`}`;
		const move = how => (editor.depthMove ? editor.depthMove(target, how) : change(() => store.depthMove(target, how)));
		return {
			id: 'depth', label: 'Depth', note: 'A higher depth is drawn over a lower one. Forward and backward pass the nearest thing lying on it.',
			propertyList: [{ id: 'depth', label: 'Depth', kind: 'number', value: store.depthGet(target), step: 1, set: (value) => { const depth = Number(value); return Number.isFinite(depth) && change(() => store.depthSet(target, depth, { groupKey })); } }],
			actionList: DEPTH_MOVE_LIST.map((how) => {
				const reason = store.depthMoveReasonGet(target, how);
				return { id: `depth-${how}`, label: DEPTH_MOVE_LABEL[how], isDisabled: Boolean(reason), reason, act: () => move(how) };
			}),
		};
	};
	// the label of a line, when it has one: its words, and where it stands along the line, free (an
	// arranger may place it) or set by the author (arrangers leave it), as a part of the line's length
	const labelPropertyListOf = (lineConnection) => {
		const lineId = lineConnection.id;
		const label = lineConnection.label;
		const isSet = label.isPositionSet === true;
		const partNow = editor.labelPartGet?.(lineId) ?? label.position ?? 0.5;
		return [
			{ id: 'label', label: 'Label', kind: 'text', value: label.text ?? '', placeholder: 'No words: an empty label', set: value => change(() => store.connectionSet(lineId, 'label', value)) },
			{ id: 'labelPositionState', label: 'Position', kind: 'enum', value: isSet ? 'set' : 'free', values: ['free', 'set'], valueLabels: { free: 'Free', set: 'Set' },
				set: value => change(() => (value === 'set' ? store.connectionLabelPositionSet(lineId, partNow) : store.connectionLabelPositionFree(lineId))) },
			{ id: 'labelPosition', label: 'Position ratio', kind: 'number', value: isSet ? label.position ?? 0.5 : partNow, min: 0, max: 1, step: 0.01,
				set: (value) => { const part = Number(value); return Number.isFinite(part) && change(() => store.connectionLabelPositionSet(lineId, part, { groupKey: `label-position:${lineId}` })); } },
			// its words level, or turned to run along the line where they stand (down a vertical stretch):
			// where they fit on the stretch there (else level), or always
			{ id: 'labelOrientation', label: 'Words', kind: 'enum', value: ['along', 'alongForce'].includes(label.orientation) ? label.orientation : 'horizontal', values: ['horizontal', 'along', 'alongForce'], valueLabels: { horizontal: 'Level', along: 'Along the line, where they fit', alongForce: 'Along the line, always' },
				set: value => change(() => store.connectionLabelOrientationSet(lineId, value)) },
		];
	};
	const lineSectionList = lineConnection => {
		const lineSet = (field, value, option) => change(() => store.connectionSet(lineConnection.id, field, value, option));
		const endText = endpoint => endpointIsDangling(endpoint) ? `free at ${endpoint.position.x}, ${endpoint.position.y}` : `${store.nodeGet(endpoint.nodeId)?.data?.name ?? endpoint.nodeId} / ${endpoint.handleId}`;
		return [
			// its label: there or not, its words (emptied, the label stays), where it stands; all also on the line itself
			{ id: 'line', label: 'Line', note: lineConnection.label != null ? 'Position ratio: where the label stands along the line, 0 at its start, 1 at its end. Free, an arranger may place it; set (by typing it, or dragging the label along the line), arrangers leave it.' : '', actionList: lineConnection.label != null
				? [{ id: 'label-remove', label: 'Remove label', act: () => change(() => store.connectionLabelRemove(lineConnection.id)) }]
				: [{ id: 'label-add', label: 'Add label', act: () => change(() => store.connectionLabelAdd(lineConnection.id)) }],
			propertyList: [
				...(lineConnection.label != null ? labelPropertyListOf(lineConnection) : []),
				{ id: 'lineType', label: 'Line type', kind: 'enum', value: lineConnection.renderer?.type ?? 'smoothstep', values: lineTypeList, valueLabels: lineTypeLabels, set: value => lineSet('lineType', value) },
				{ id: 'stroke', label: 'Color', kind: 'color', value: lineConnection.style?.stroke ?? '#64748b', swatchList: LINE_STROKE_SWATCH_LIST, set: (value, option) => lineSet('stroke', value, option) },
				{ id: 'strokeWidth', label: 'Thickness', kind: 'number', value: lineConnection.style?.strokeWidth ?? 1.5, min: 0.5, max: 12, step: 0.5, set: value => lineSet('strokeWidth', value) },
				{ id: 'strokeDash', label: 'Dash', kind: 'enum', value: store.strokeDashGet(lineConnection), values: strokeDashList.map(item => item.id), valueLabels: Object.fromEntries(strokeDashList.map(item => [item.id, item.label])), set: value => lineSet('strokeDash', value) },
				{ id: 'markerStart', label: 'Start arrow', kind: 'enum', value: lineConnection.markerStart ?? 'none', values: markerTypeList, valueLabels: markerLabels, set: value => lineSet('markerStart', value) },
				{ id: 'markerEnd', label: 'End arrow', kind: 'enum', value: lineConnection.markerEnd ?? 'arrowClosed', values: markerTypeList, valueLabels: markerLabels, set: value => lineSet('markerEnd', value) },
				{ id: 'isAnimated', label: 'Animated', kind: 'bool', value: Boolean(lineConnection.isAnimated), set: value => lineSet('isAnimated', value) },
			] },
			...routeSectionList(lineConnection),
			{ id: 'ends', label: 'Ends', note: 'Drag an end of the line to move it to another handle, or let it go free.', propertyList: [
				{ id: 'source', label: 'From', kind: 'text', value: endText(lineConnection.source), isReadOnly: true, set: () => false },
				{ id: 'target', label: 'To', kind: 'text', value: endText(lineConnection.target), isReadOnly: true, set: () => false },
			], actionList: [] },
			...[depthSectionOf({ connectionId: lineConnection.id })].filter(Boolean),
			{ id: 'line-actions', label: '', propertyList: [], actionList: [
				{ id: 'connection-remove', label: 'Remove line', kind: 'danger', act: () => change(() => store.connectionRemove(lineConnection.id)) },
			] },
		];
	};

	// ---- the route of a line (card-diagram-connection-line.md) ----
	// the two ends where the canvas drew them; undefined when it has not (the card
	// then offers what needs no geometry)
	const endsGet = lineConnection => editor.connectionEndsGet?.(lineConnection.id);
	const directionProperty = (id, label, value, allowedList, set) => ({
		id, label, kind: 'enum', value: value ?? 'auto',
		values: ['auto', ...ROUTE_DIRECTION_LIST.filter(direction => allowedList.includes(direction) || direction === value)],
		valueLabels: directionLabels,
		set: next => change(() => set(next === 'auto' ? null : next)),
	});
	const vectorPropertyList = (id, label, vector, set) => ['x', 'y'].map(axis => ({
		id: `${id}-${axis}`, label: `${label} ${axis.toUpperCase()}`, kind: 'number', value: vector[axis], step: 1,
		set: value => { const size = Number(value); return Number.isFinite(size) && change(() => set({ ...vector, [axis]: size }, `route:${id}-${axis}`)); },
	}));
	const routeSectionList = lineConnection => {
		const lineType = store.connectionLineTypeGet(lineConnection);
		if (!routeTypeHasAnchors(lineType)) return [{ id: 'route', label: 'Route', note: store.connectionRouteReasonGet(lineConnection), propertyList: [], actionList: [] }];
		const lineId = lineConnection.id;
		const route = store.connectionRouteGet(lineId);
		const ends = endsGet(lineConnection);
		const resolved = ends ? routeResolve(lineType, route, ends) : null;
		const count = route?.anchorList?.length ?? 0;
		const pointNeighbour = role => {
			if (!ends) return null;
			const anchorList = resolved.anchorList;
			if (role === 'source') return anchorList[0] ?? routeEndPointGet(ends, 'target');
			return anchorList[anchorList.length - 1] ?? routeEndPointGet(ends, 'source');
		};
		const propertyList = [];
		for (const [role, label] of [['source', 'Start handle'], ['target', 'End handle']]) {
			const handle = route?.[role]?.handle;
			const setEnd = (value, groupKey) => store.connectionEndHandleSet(lineId, role, value, groupKey ? { groupKey: `${groupKey}:${lineId}` } : undefined);
			if (routeTypeIsBezier(lineType)) {
				propertyList.push({ id: `${role}-handle`, label, kind: 'bool', value: Boolean(handle), set: value => change(() => setEnd(value ? endHandleDefaultGet(role, ends) : null)) });
				if (handle) propertyList.push(...vectorPropertyList(`${role}-handle`, label, handle, setEnd));
			} else {
				const neighbour = pointNeighbour(role);
				propertyList.push(directionProperty(`${role}-handle`, label, handle, neighbour ? routeDirectionFacingList(routeEndPointGet(ends, role), neighbour) : ROUTE_DIRECTION_LIST, setEnd));
			}
		}
		return [{
			id: 'route', label: 'Route',
			note: 'Double-click the line to add an anchor. Drag an anchor to move it; select one and press Delete to remove it. Drag a handle at an end to set the way the line leaves or arrives.',
			propertyList,
			actionList: [
				{ id: 'anchors-open', label: `Anchors (${count})`, act: () => { editor.navigate([...store.linePathGet(lineId), { kind: 'anchors' }]); return true; } },
				{ id: 'anchor-add', label: 'Add anchor', isDisabled: !ends, reason: 'The line is not drawn yet.', act: () => change(() => Boolean(editor.anchorAdd(lineId))) },
				{ id: 'route-clear', label: 'Reset route', isDisabled: !route, reason: 'The line has no route to reset.', act: () => change(() => store.connectionRouteSet(lineId, null)) },
			],
		}];
	};
	const endHandleDefaultGet = (role, ends) => {
		const side = ends ? (role === 'source' ? ends.sourcePosition : ends.targetPosition) : null;
		return { left: { x: -endHandleVectorSize, y: 0 }, right: { x: endHandleVectorSize, y: 0 }, top: { x: 0, y: -endHandleVectorSize }, bottom: { x: 0, y: endHandleVectorSize } }[side] ?? { x: endHandleVectorSize, y: 0 };
	};
	const anchorListViewBuild = lineConnection => {
		const lineId = lineConnection.id;
		const anchorList = store.connectionRouteGet(lineId)?.anchorList ?? [];
		const linePath = store.linePathGet(lineId);
		const ends = endsGet(lineConnection);
		return {
			type: 'list', id: 'anchors', label: `Anchors (${anchorList.length})`,
			itemList: anchorList.map(anchor => {
				const point = ends ? routeAnchorPointGet(anchor, ends) : null;
				return { id: anchor.id, name: anchor.id, sub: point ? `${Math.round(point.x)}, ${Math.round(point.y)}` : `along ${anchor.along}`, isSelected: false, path: [...linePath, { kind: 'anchors' }, { kind: 'anchor', id: anchor.id }], isRemovable: true, removeReason: '' };
			}),
			isReorderable: false, reorderReason: 'Anchors follow the line in order; a new one is placed where it is added.',
			move: () => false,
			remove: id => change(() => store.connectionAnchorRemove(lineId, id)),
			add: { id: 'anchor-add', label: 'Add anchor', isDisabled: !ends, reason: 'The line is not drawn yet.', act: () => change(() => Boolean(editor.anchorAdd(lineId))) },
			note: anchorList.length ? '' : 'Double-click the line to add an anchor where it runs.',
			sectionList: [],
		};
	};
	const anchorSectionList = (lineConnection, anchorId) => {
		const lineId = lineConnection.id;
		const lineType = store.connectionLineTypeGet(lineConnection);
		const route = store.connectionRouteGet(lineId);
		const anchorList = route?.anchorList ?? [];
		const anchorIndex = anchorList.findIndex(item => item.id === anchorId);
		const anchor = anchorList[anchorIndex];
		if (!anchor) return [];
		const ends = endsGet(lineConnection);
		const point = ends ? routeAnchorPointGet(anchor, ends) : null;
		const moveGroup = axis => ({ groupKey: `route:${lineId}/${anchorId}/${axis}` });
		const place = {
			id: 'anchor', label: 'Anchor', actionList: [],
			note: 'Along says which end it follows: 0 moves with the start, 1 with the end, between takes a share of each.',
			propertyList: [
				...(point ? ['x', 'y'].map(axis => ({
					id: axis, label: axis.toUpperCase(), kind: 'number', value: Math.round(point[axis] * 100) / 100, step: 1,
					set: value => { const size = Number(value); return Number.isFinite(size) && change(() => store.connectionAnchorMove(lineId, anchorId, { point: { ...point, [axis]: size }, ends, along: anchor.along }, moveGroup(axis))); },
				})) : []),
				{ id: 'along', label: 'Along', kind: 'number', value: anchor.along, min: 0, max: 1, step: 0.05, set: value => {
					const along = Number(value);
					if (!Number.isFinite(along)) return false;
					return change(() => store.connectionAnchorMove(lineId, anchorId, point ? { point, ends, along } : { along }, moveGroup('along')));
				} },
			],
		};
		const remove = { id: 'anchor-remove', label: 'Remove anchor', kind: 'danger', act: () => change(() => store.connectionAnchorRemove(lineId, anchorId)) };
		if (!routeTypeIsBezier(lineType)) {
			const resolved = ends ? routeResolve(lineType, route, ends) : null;
			const neighbourOf = index => (index < 0 ? routeEndPointGet(ends, 'source') : index >= anchorList.length ? routeEndPointGet(ends, 'target') : resolved.anchorList[index]);
			const allowed = index => (ends ? routeDirectionFacingList(point, neighbourOf(index)) : ROUTE_DIRECTION_LIST);
			const handleSet = side => value => store.connectionAnchorHandleSet(lineId, anchorId, side, value);
			return [place, {
				id: 'anchor-handles', label: 'Handles', actionList: [remove],
				note: 'A handle says which way the line runs from the anchor. Auto takes the direction that gives the whole line the fewest bends.',
				propertyList: [
					directionProperty('in', 'In', anchor.handleIn, allowed(anchorIndex - 1), handleSet('in')),
					directionProperty('out', 'Out', anchor.handleOut, allowed(anchorIndex + 1), handleSet('out')),
				],
			}];
		}
		const isCoupled = anchor.isCoupled !== false;
		const handleSet = side => (value, groupKey) => store.connectionAnchorHandleSet(lineId, anchorId, side, value, { groupKey: groupKey ? `${groupKey}:${lineId}/${anchorId}` : null });
		return [place, {
			id: 'anchor-handles', label: 'Handles',
			note: 'Coupled handles stay on one straight line: the curve is smooth through the anchor. Alt + drag a handle to decouple it.',
			propertyList: [
				{ id: 'coupled', label: 'Coupled', kind: 'bool', value: isCoupled, set: value => change(() => store.connectionAnchorCoupleSet(lineId, anchorId, value)) },
				...(anchor.handleIn ? vectorPropertyList('in', 'In', anchor.handleIn, handleSet('in')) : []),
				...(anchor.handleOut ? vectorPropertyList('out', 'Out', anchor.handleOut, handleSet('out')) : []),
			],
			actionList: [
				{ id: 'handles-pull', label: 'Pull out handles', isDisabled: !ends, reason: 'The line is not drawn yet.', act: () => change(() => store.connectionAnchorHandlesPull(lineId, anchorId, ends)) },
				{ id: 'handle-in-remove', label: 'Remove in handle', isDisabled: !anchor.handleIn, reason: 'It has none.', act: () => change(() => store.connectionAnchorHandleSet(lineId, anchorId, 'in', null)) },
				{ id: 'handle-out-remove', label: 'Remove out handle', isDisabled: !anchor.handleOut, reason: 'It has none.', act: () => change(() => store.connectionAnchorHandleSet(lineId, anchorId, 'out', null)) },
				remove,
			],
		}];
	};
	// the view of a line: its settings, the list of its anchors, or one anchor
	const lineViewBuild = lineConnection => {
		if (!lineConnection) return { type: 'detail', sectionList: [] };
		if (display.view === 'list' && display.isAnchors) return anchorListViewBuild(lineConnection);
		if (display.anchorId) return { type: 'detail', sectionList: anchorSectionList(lineConnection, display.anchorId) };
		// the sections the features of the editor add for a line, before its actions
		const sectionList = lineSectionList(lineConnection);
		const featureSectionList = (editor.featureList ?? []).flatMap(session => session.cardSectionListGet?.({ kind: 'line', connectionId: lineConnection.id }, editor) ?? []);
		if (featureSectionList.length) sectionList.splice(Math.max(0, sectionList.length - 1), 0, ...featureSectionList);
		return { type: 'detail', sectionList };
	};

	// ---- a line by itself ----
	if (!node) {
		model.view = lineViewBuild(connection);
		return model;
	}

	const rows = schema ? store.rowsGet(node) : [];
	const row = display.rowId ? rows.find(item => item.id === display.rowId) : undefined;
	const rowIndex = row ? rows.indexOf(row) : -1;
	const field = display.fieldId && schema ? schema.fieldList.find(item => item.id === display.fieldId) : undefined;
	const fieldIndex = field ? schema.fieldList.indexOf(field) : -1;
	const labelRowLower = schema?.labelRow.toLowerCase() ?? 'row';
	const labelFieldLower = schema?.labelField.toLowerCase() ?? 'column';
	const isFieldListFixed = Boolean(schema) && !schema.isFieldListEditable;
	const reasonFieldListFixed = schema?.reasonFieldListFixed || '';
	const rowInsertAction = (id, label, index) => ({ id, label, act: () => change(() => Boolean(store.rowInsert(nodeId, index))) });
	const columnInsertAction = (id, label, index) => ({ id, label, isDisabled: isFieldListFixed, reason: reasonFieldListFixed, act: () => change(() => Boolean(store.columnInsert(nodeId, index))) });

	// the views of the card: the list, or one view with the parameters of its mode
	const viewViewBuild = () => {
		const nodeSegment = { kind: 'node', id: nodeId };
		const declared = node.data.viewList ?? [];
		const modeList = schema.viewModeList ?? ['plain'];
		const source = cardViewSourceOf(node.data, schema.rowListKey);
		if (!display.viewId) {
			const defaultId = cardViewListGet(node.data).find(view => view.id === node.data.viewDefault)?.id ?? cardViewListGet(node.data)[0].id;
			const current = store.cardViewGet(nodeId);
			const itemList = cardViewListGet(node.data).map(view => ({
				id: view.id, name: cardViewLabelOf(view), badge: `${CARD_VIEW_MODE_LABEL[view.mode]}${view.id === defaultId ? ' · default' : ''}`, sub: view.isImplicit ? 'Every card has this view until it declares others.' : '',
				isSelected: view.id === current.id, path: view.isImplicit ? [nodeSegment] : [nodeSegment, { kind: 'views' }, { kind: 'view', id: view.id }],
				isRemovable: !view.isImplicit, removeReason: 'A card keeps at least one view.',
			}));
			return {
				type: 'list', id: 'views', label: `Views (${itemList.length})`, itemList,
				isReorderable: declared.length > 1, reorderReason: 'One view cannot be reordered.',
				move: (indexFrom, indexTo) => change(() => store.viewMove(nodeId, indexFrom, indexTo)),
				remove: id => change(() => store.viewRemove(nodeId, id)),
				add: { id: 'view-add', label: 'Add view', act: () => change(() => store.viewAdd(nodeId) !== null) },
				note: '', sectionList: [],
			};
		}
		const view = declared.find(item => item.id === display.viewId);
		const set = (patch, options) => change(() => store.viewSet(nodeId, view.id, patch, options));
		const propertyList = [
			{ id: 'label', label: 'Label', kind: 'text', value: view.label ?? '', set: value => set({ label: value }, { groupKey: `view:${nodeId}/${view.id}/label` }) },
			{ id: 'mode', label: 'View mode', kind: 'enum', value: view.mode, values: modeList, valueLabels: CARD_VIEW_MODE_LABEL, set: value => set({ mode: value }) },
		];
		if (view.mode === 'column' && source.recordList.length) {
			propertyList.push({ id: 'valueRowId', label: 'Values of', kind: 'enum', value: view.valueRowId ?? '', values: ['', ...source.recordList.map(record => record.id)], valueLabels: { '': 'No record' }, set: value => set({ valueRowId: value || undefined }) });
		}
		if (view.mode === 'row') {
			const shown = view.fieldDisplay ?? source.columnList.map(column => column.id);
			for (const column of source.columnList) {
				propertyList.push({ id: `field:${column.id}`, label: column.label, kind: 'bool', value: shown.includes(column.id), isReadOnly: shown.length === 1 && shown[0] === column.id, set: value => set({ fieldDisplay: source.columnList.map(item => item.id).filter(id => (id === column.id ? value : shown.includes(id))) }) });
			}
		}
		const noteOfMode = { plain: 'The rows of the card as they are.', column: 'A row for each column of the table, with the values of a record beside them if one is chosen.', row: 'A row for each record of the table: the columns checked above are the ones shown.' };
		return { type: 'detail', sectionList: [
			{ id: 'view', label: 'View', propertyList, note: `${noteOfMode[view.mode]}${source.recordList.length || !modeList.includes('row') ? '' : ' A row view needs the records of the table, written as rows in the source.'}`, actionList: [] },
			{ id: 'view-actions', label: '', propertyList: [], actionList: [
				{ id: 'row-display', label: 'Choose rows and row breaks', act: () => editor.navigate([nodeSegment, { kind: 'rowDisplay' }]) },
				{ id: 'view-default', label: 'Make default', isDisabled: node.data.viewDefault === view.id, reason: 'It is the default.', act: () => change(() => store.viewDefaultSet(nodeId, view.id)) },
				{ id: 'view-remove', label: 'Remove view', kind: 'danger', act: () => change(() => store.viewRemove(nodeId, view.id)) },
			] },
		] };
	};

	// what the card shows when read: the rows and row breaks in their order, then the rows
	// left out, which a drag up among them shows. one row break opens its own text
	const rowDisplayViewBuild = () => {
		const listPath = [{ kind: 'node', id: nodeId }, { kind: 'rowDisplay' }];
		const list = store.rowDisplayCurrentGet(nodeId);
		if (display.rowBreakIndex !== undefined) {
			const entry = list[display.rowBreakIndex];
			return { type: 'detail', sectionList: [{ id: 'row-break', label: 'Row break', propertyList: [
				{ id: 'text', label: 'Text', kind: 'text', value: typeof entry === 'object' ? entry.break : '', set: value => change(() => store.rowBreakTextSet(nodeId, display.rowBreakIndex, value)) },
				{ id: 'rowList', label: 'Rows behind it', kind: 'text', value: (typeof entry === 'object' ? entry.rowList ?? [] : []).join(', '), set: value => change(() => store.rowBreakFoldSet(nodeId, display.rowBreakIndex, { rowList: String(value).split(',').map(id => id.trim()).filter(Boolean) })) },
				...(typeof entry === 'object' && entry.rowList ? [{ id: 'isExpanded', label: 'Open at first', kind: 'bool', value: entry.isExpanded === true, set: value => change(() => store.rowBreakFoldSet(nodeId, display.rowBreakIndex, { isExpanded: value })) }] : []),
			], note: 'Words beside the mark: what was left out here. Rows behind it, by their ids separated by commas, can be opened by a reader. Empty, only the mark is drawn.', actionList: [
				{ id: 'row-break-remove', label: 'Remove row break', kind: 'danger', act: () => change(() => store.rowDisplayEntryRemove(nodeId, display.rowBreakIndex)) },
			] }] };
		}
		const view = store.cardViewGet(nodeId);
		const viewRows = store.cardViewRowsGet(nodeId);
		const isPlainRows = view.mode === 'plain';
		const nameOf = item => (isPlainRows ? rowNameGet(item, schema) : String(item?.label ?? item?.name ?? item?.id ?? ''));
		const rowOf = id => viewRows.find(item => item.id === id);
		const idShownList = cardRowDisplayIdListOf(list);
		const hiddenList = viewRows.filter(item => !idShownList.includes(item.id));
		const rowPath = id => (isPlainRows ? selectionPathBuild(nodeId, { rowId: id }) : listPath);
		const itemList = [
			...list.map((entry, index) => (typeof entry === 'string' && entry !== '...'
				? { id: `shown:${entry}`, name: nameOf(rowOf(entry)), isSelected: false, path: rowPath(entry), isRemovable: !store.rowHideReasonGet(nodeId, entry), removeReason: store.rowHideReasonGet(nodeId, entry) }
				: { id: `break:${index}`, name: 'Row break', sub: typeof entry === 'object' ? entry.break : '', badge: entry.rowList ? `${entry.rowList.length} behind it` : 'break', isSelected: false, path: [...listPath, { kind: 'rowBreak', index }], isRemovable: true, removeReason: '' })),
			...hiddenList.map(item => ({ id: `hidden:${item.id}`, name: nameOf(item), badge: 'not shown', isSelected: false, path: rowPath(item.id), isRemovable: false, removeReason: 'It is not shown: drag it up, or open it, to show it.' })),
		];
		return {
			type: 'list', id: 'row-display', label: `Shown when reading (${idShownList.length} of ${viewRows.length})`,
			itemList,
			isReorderable: itemList.length > 1, reorderReason: 'Nothing to reorder.',
			move: (indexFrom, indexTo) => change(() => {
				if (indexFrom >= list.length) return indexTo < list.length ? store.rowShownSet(nodeId, hiddenList[indexFrom - list.length].id, true, indexTo) : false;
				return store.rowDisplayMove(nodeId, indexFrom, Math.min(indexTo, list.length - 1));
			}),
			remove: id => change(() => store.rowDisplayEntryRemove(nodeId, itemList.findIndex(item => item.id === id))),
			add: { id: 'row-break-add', label: 'Insert row break', isDisabled: Boolean(store.rowBreakInsertReasonGet(nodeId, list.length)), reason: store.rowBreakInsertReasonGet(nodeId, list.length), act: () => change(() => store.rowBreakInsert(nodeId) !== null) },
			note: view.rowDisplay ? '' : 'All are shown, in their order: a change here starts a list of its own.',
			sectionList: [],
		};
	};

	// ---- the handles of the node (card-diagram-impl.md#the-handles-of-a-node) ----
	// the list, or one handle: the part it stands on, its side and place along it, which way lines go
	// through it, how many it takes. On the canvas meanwhile: its handles named, dragged along the
	// edge, a + where one may be added (DiagramRender.jsx)
	const handlesPath = [{ kind: 'node', id: nodeId }, { kind: 'handles' }];
	const handleViewBuild = () => {
		const handleList = store.nodeHandleListGet(nodeId);
		const anchorList = store.nodeAnchorListGet(nodeId);
		const partLabelOf = (target) => {
			if (target === 'body') return 'The node';
			if (target === 'header') return 'Its title line';
			if (target === 'footer') return 'Its footer';
			const rowId = schema && target.startsWith(`${schema.anchorPrefix}/`) ? target.slice(schema.anchorPrefix.length + 1) : null;
			const row = rowId ? rows.find(item => item.id === rowId) : undefined;
			return row ? `${schema.labelRow} "${rowNameGet(row, schema) || row.id}"` : target;
		};
		const lineCountOf = handleId => store.handleConnectionCountGet(nodeId, handleId);
		const add = { id: 'handle-add', label: 'Add handle', isDisabled: store.kind !== 'diagram', reason: 'A standalone card has no lines.', act: () => Boolean(editor.handleAdd ? editor.handleAdd(nodeId) : change(() => store.handleAdd(nodeId))) };
		const handle = display.handleId ? handleList.find(item => item.id === display.handleId) : null;
		if (!handle) {
			return {
				type: 'list', id: 'handles', label: `Handles (${handleList.length})`,
				itemList: handleList.map((item) => {
					const count = lineCountOf(item.id);
					return {
						id: item.id, name: item.id, badge: HANDLE_DIRECTION_LABEL[item.direction],
						sub: [item.anchor.target === 'body' ? '' : partLabelOf(item.anchor.target), `${HANDLE_SIDE_LABEL[item.anchor.side]} side, at ${item.anchor.offset}`, count ? `${count} line${count === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · '),
						isSelected: false, path: [...handlesPath, { kind: 'handle', id: item.id }], isRemovable: true, removeReason: '',
					};
				}),
				isReorderable: false, reorderReason: 'Handles have no order: each stands where its part, side and place say.',
				move: () => false,
				remove: id => change(() => store.handleRemove(nodeId, id, positionGet)),
				add,
				note: handleList.length ? 'On the canvas: drag a handle along the edge to move it; click + where a new one may go.' : 'No handle: a line has nowhere to attach. Add one here, or click + on an edge of the node.',
				sectionList: [],
			};
		}
		const anchor = anchorList.find(item => item.id === handle.anchor.target);
		const count = lineCountOf(handle.id);
		const set = command => change(command);
		return { type: 'detail', sectionList: [
			{ id: 'handle', label: 'Handle', actionList: [],
				note: 'Offset ratio: where it stands along its side, 0 at the top or left end, 1 at the bottom or right end. On the canvas, drag the handle along the edge, or round a corner to another side. Square shown: its square is drawn when the diagram is read (its lines end there either way).',
				propertyList: [
					...(anchorList.length > 1 ? [{ id: 'part', label: 'On', kind: 'enum', value: handle.anchor.target, values: anchorList.map(item => item.id), valueLabels: Object.fromEntries(anchorList.map(item => [item.id, partLabelOf(item.id)])), isSearchable: anchorList.length > 8, set: value => set(() => store.handleAnchorSet(nodeId, handle.id, { target: value })) }] : []),
					{ id: 'side', label: 'Side', kind: 'enum', value: handle.anchor.side, values: anchor?.sideList ?? [handle.anchor.side], valueLabels: HANDLE_SIDE_LABEL, set: value => set(() => store.handleAnchorSet(nodeId, handle.id, { side: value })) },
					{ id: 'offset', label: 'Offset ratio', kind: 'number', value: handle.anchor.offset, min: 0, max: 1, step: HANDLE_OFFSET_STEP, set: (value) => { const offset = Number(value); return Number.isFinite(offset) && set(() => store.handleAnchorSet(nodeId, handle.id, { offset }, { groupKey: `handle-offset:${nodeId}/${handle.id}` })); } },
					{ id: 'direction', label: 'Lines', kind: 'enum', value: handle.direction, values: HANDLE_DIRECTION_LIST, valueLabels: HANDLE_DIRECTION_LABEL, set: value => set(() => store.handleDirectionSet(nodeId, handle.id, value)) },
					{ id: 'accepts', label: 'Takes', kind: 'enum', value: handle.attachPolicy, values: ['multiple', 'single'], valueLabels: { multiple: 'Many lines', single: 'One line' }, set: value => set(() => store.handleAttachPolicySet(nodeId, handle.id, value)) },
					{ id: 'shown', label: 'Square shown', kind: 'bool', value: !handle.isMarkerHidden, set: value => set(() => store.handleMarkerHiddenSet(nodeId, handle.id, !value)) },
				] },
			{ id: 'handle-actions', label: '',
				note: count ? `${count} line${count === 1 ? ' ends' : 's end'} here. In: lines arrive, out: they leave.` : 'No line ends here yet: drag from it to draw one. In: lines arrive, out: they leave.',
				propertyList: [], actionList: [
					{ id: 'handle-remove', label: 'Remove handle', kind: 'danger', act: () => (editor.removeAsk ? editor.removeAsk() : change(() => store.handleRemove(nodeId, handle.id, positionGet))) },
				] },
		] };
	};

	switch (display.tab) {
		case 'table': {
			if (display.isViews) {
				model.view = viewViewBuild();
				return model;
			}
			const sectionList = [];
			// a card: the properties of its schema; what is no card: those of its kind and those its data declares (a label carrying settings)
			// a property of a kind may say when it is shown at all (isShownGet(data): the columns of a stack in a grid)
			const nodePropertyList = schema ? schema.nodePropertyList : nodePropertyListGet(node, store.registry).filter(definition => (definition.isDeclared || definition.id !== 'name' || node.data.name !== undefined) && (!definition.isShownGet || definition.isShownGet(node.data)));
			sectionList.push({ id: 'node', label: schema?.labelNode ?? 'Node', propertyList: nodePropertyList.map(definition => ({ ...propertyOf(definition, node.data, (id, value) => store.fieldSet(nodeId, null, id, value)), min: definition.min, max: definition.max, step: definition.step, placeholder: definition.placeholder, isReadOnly: definition.isReadOnly === true })), actionList: [] });
			if (schema) {
				const viewCurrent = store.cardViewGet(nodeId);
				const isChosen = Boolean(viewCurrent.rowDisplay);
				const viewList = cardViewListGet(node.data);
				sectionList.push({
					id: 'display', label: 'Display',
					propertyList: [
						...(node.data.viewList?.length > 1 ? [{ id: 'viewDefault', label: 'Default view', kind: 'enum', value: node.data.viewDefault ?? '', values: ['', ...viewList.map(view => view.id)], valueLabels: { '': 'The first', ...Object.fromEntries(viewList.map(view => [view.id, cardViewLabelOf(view)])) }, set: value => change(() => store.viewDefaultSet(nodeId, value || null)) }] : []),
						{ id: 'viewSwitcher', label: 'View switcher', kind: 'bool', value: cardViewSwitcherIsShown(node.data), set: value => change(() => store.viewSwitcherShownSet(nodeId, value)) },
						{ id: 'rowDisplayMode', label: `${schema.labelRowPlural} shown`, kind: 'enum', value: isChosen ? 'chosen' : 'all', values: ['all', 'chosen'], valueLabels: { all: 'All', chosen: 'Chosen' }, set: value => change(() => store.rowDisplaySet(nodeId, value === 'chosen' ? store.rowDisplayCurrentGet(nodeId) : null)) },
						...(schema.displayPropertyList ?? []).map(definition => propertyOf(definition, node.data, (id, value) => store.fieldSet(nodeId, null, id, value, value === '' || value === false))),
					],
					note: viewCurrent.isImplicit ? '' : `Rows shown and row breaks are those of the view shown: ${cardViewLabelOf(viewCurrent)}.`,
					actionList: [
						{ id: 'views', label: `Views (${viewList.length})`, act: () => editor.navigate([{ kind: 'node', id: nodeId }, { kind: 'views' }]) },
						{ id: 'row-display', label: 'Choose rows and row breaks', act: () => editor.navigate([{ kind: 'node', id: nodeId }, { kind: 'rowDisplay' }]) },
					],
				});
			}
			// a container: its footer (DiagramContainFooter.js), what it shows by its mode; also added,
			// typed and removed where it stands on the canvas
			if (store.kind === 'diagram' && store.nodeIsContainer?.(nodeId)) {
				const footer = store.containFooterGet(nodeId);
				sectionList.push({ id: 'container-footer', label: 'Footer', propertyList: [
					{ id: 'footer-mode', label: 'Shows', kind: 'enum', value: footer ? footer.mode : 'none', values: ['none', ...CONTAIN_FOOTER_MODE_LIST], valueLabels: { none: 'No footer', ...CONTAIN_FOOTER_MODE_LABEL },
						set: value => change(() => (value === 'none' ? store.containFooterRemove(nodeId) : store.containFooterSet(nodeId, { mode: value, text: footer?.text ?? '' }))) },
					...(footer?.mode === 'text' ? [{ id: 'footer-text', label: 'Message', kind: 'text', value: footer.text, placeholder: 'No words: an empty footer', set: value => change(() => store.containFooterSet(nodeId, { mode: 'text', text: value })) }] : []),
				], actionList: [] });
			}
			// a group (card-diagram-impl.md#groups): its name, what it holds, what can be done with it; a
			// thing in a group: its group, and a way out of it
			if (store.kind === 'diagram' && store.nodeIsGroup?.(nodeId)) {
				const heldList = node.group?.nodeIdList ?? [];
				const heldNameList = heldList.map(id => (store.nodeIsGroup(id) ? groupNameOf(store.nodeGet(id)).name : nodeWordsOf(store.nodeGet(id))));
				sectionList.push({
					id: 'group', label: 'Group',
					propertyList: [
						{ id: 'group-name', label: 'Name', kind: 'text', value: node.data?.name ?? '', placeholder: GROUP_NAME_DEFAULT, set: value => change(() => store.nodeDataSet(nodeId, ['name'], String(value).trim() ? value : undefined)) },
						// drawn while read and not selected, or only while selected (card-diagram-impl.md#holding-things)
						{ id: 'group-frame', label: 'Frame', kind: 'enum', value: node.group?.isFrameShown ? 'shown' : 'hidden', values: ['hidden', 'shown'], valueLabels: { hidden: 'Hidden', shown: 'Shown' }, set: value => change(() => store.groupFrameSet(nodeId, value === 'shown')) },
					],
					note: `Holds ${heldList.length} ${heldList.length === 1 ? 'thing' : 'things'}: ${heldNameList.slice(0, 6).join(', ')}${heldNameList.length > 6 ? ` and ${heldNameList.length - 6} more` : ''}. A drag of its name moves everything in it; a click on a thing in it selects that thing, Alt + click its group.`,
					actionList: [
						{ id: 'group-select-held', label: 'Select what it holds', act: () => { editor.selectKeyListSet?.(heldList.map(id => `node:${id}`), { gesture: 'box' }); return true; } },
						{ id: 'group-ungroup', label: 'Ungroup', act: () => { editor.ungroupNodeList?.([nodeId]); return true; } },
					],
				});
			}
			const groupIdOfNode = store.kind === 'diagram' ? store.groupOfGet?.(nodeId) : null;
			if (groupIdOfNode) {
				const groupName = groupNameOf(store.nodeGet(groupIdOfNode)).name;
				sectionList.push({ id: 'group-of', label: 'In a group', propertyList: [], note: `In "${groupName}". Alt + click selects the group.`, actionList: [
					{ id: 'group-up', label: 'Select its group', act: () => { editor.select(groupIdOfNode); return true; } },
					{ id: 'group-leave', label: 'Take out of the group', act: () => change(() => store.groupLeave(nodeId)) },
				] });
			}
			const size = sizeSectionOf(nodeId);
			if (size) sectionList.push(size);
			// its colors (DiagramNodeStyle.js): the keys of node.style its kind draws
			const style = styleSectionOf(nodeId);
			if (style) sectionList.push(style);
			// what it is drawn over and under (DiagramDepth.js)
			const depth = depthSectionOf({ nodeId });
			if (depth) sectionList.push(depth);
			const header = schema ? handleSection('header', 'Title handles', schema.isHeaderHandleAllowed(node.data)) : null;
			if (header) sectionList.push(header);
			// the footer: shown by itself, or because a line leaves the bottom of the card
			if (schema) {
				const isFooterWritten = node.data.footer !== undefined && node.data.footer !== false;
				const isFooterNeeded = !isFooterWritten && cardFooterIsShown(node);
				sectionList.push({ id: 'footer', label: 'Footer', propertyList: [
					{ id: 'footer-shown', label: 'Shown', kind: 'bool', value: isFooterWritten || isFooterNeeded, isReadOnly: isFooterNeeded, set: value => change(() => store.cardFooterSet(nodeId, value)) },
					...(isFooterWritten || isFooterNeeded ? [{ id: 'footer-text', label: 'Text', kind: 'text', value: cardFooterTextOf(node.data), set: value => change(() => store.fieldSet(nodeId, null, 'footer', value)) }] : []),
				], note: isFooterNeeded ? 'Shown while a line leaves the bottom of the card.' : '', actionList: [] });
				const footer = isFooterWritten || isFooterNeeded ? handleSection('footer', 'Footer handles', true, ['bottom', 'left', 'right']) : null;
				if (footer) sectionList.push(footer);
			}
			// a feature of the editor (node-registry.js: feature) may place the node, and then says where
			// it stands in its own sections; its own position is then nothing to remember or lock
			const featureList = editor.featureList ?? [];
			// a node a container holds: its place is the container's, which says where it stands among the
			// others; it is taken out on the canvas (dragged out, or its right-click), or here
			const containerId = store.kind === 'diagram' ? store.containerOfGet(nodeId) : null;
			if (containerId) {
				const container = store.nodeGet(containerId);
				const heldList = container.contain?.nodeIdList ?? [];
				const containerName = store.containerNameGet(containerId) || containerId;
				const index = heldList.indexOf(nodeId);
				sectionList.push({ id: 'contain', label: 'Position', propertyList: [], note: `Held by "${containerName}", ${index + 1} of ${heldList.length}: its place is the container's. Drag it among the others, or out of it.`, actionList: [
					{ id: 'contain-up', label: 'Move up', isDisabled: index <= 0, reason: 'Already first.', act: () => change(() => store.nodeContainSet(containerId, nodeId, index - 1)) },
					{ id: 'contain-down', label: 'Move down', isDisabled: index >= heldList.length - 1, reason: 'Already last.', act: () => change(() => store.nodeContainSet(containerId, nodeId, index + 1)) },
					{ id: 'contain-out', label: `Take out of "${containerName}"`, act: () => {
						const containerPosition = editor.nodePositionGet?.(containerId);
						const containerSize = editor.nodeSizeGet?.(containerId);
						const nodePosition = editor.nodePositionGet?.(nodeId);
						const position = containerPosition && containerSize ? { x: containerPosition.x + containerSize.width + 32, y: nodePosition?.y ?? containerPosition.y } : nodePosition ?? { x: 0, y: 0 };
						return change(() => store.nodeContainRelease(nodeId, position));
					} },
				] });
			}
			// a group around what it holds has no place of its own to remember or lock
			const isGroupFit = store.nodeIsGroup?.(nodeId) && !node.size;
			if (store.kind === 'diagram' && !containerId && !isGroupFit && !featureList.some(session => session.nodeIsPlaced?.(nodeId))) {
				const isRemembered = Boolean(node.position && node.position !== 'auto');
				sectionList.push({ id: 'position', label: 'Position', propertyList: [
					{ id: 'remember', label: 'Remember', kind: 'bool', value: isRemembered, isReadOnly: Boolean(node.isPositionLocked), set: value => change(() => store.positionRememberSet(nodeId, value, editor.nodePositionGet(nodeId))) },
					{ id: 'lock', label: 'Locked', kind: 'bool', value: Boolean(node.isPositionLocked), set: value => change(() => store.positionLockSet(nodeId, value, editor.nodePositionGet(nodeId))) },
				], actionList: [] });
			}
			for (const session of featureList) sectionList.push(...(session.cardSectionListGet?.({ kind: 'node', nodeId }, editor) ?? []));
			// what its kind says of a node beside its properties (a card holding a component: its data as text);
			// a section saying what the node is (isLead: the kind of a component in its family) comes first
			const kindSectionList = store.registry?.kindByType[node.renderer?.type]?.contract.cardSectionListGet?.({ nodeId, node, store, editor, change }) ?? [];
			sectionList.unshift(...kindSectionList.filter(section => section.isLead));
			sectionList.push(...kindSectionList.filter(section => !section.isLead));
			sectionList.push({ id: 'node-actions', label: '', propertyList: [], actionList: [
				...(schema ? [rowInsertAction('row-add', `Add ${labelRowLower}`)] : []),
				...(schema ? [columnInsertAction('column-add', `Add ${labelFieldLower}`)] : []),
				// as Delete does: what depends on it said first, a node a feature places taken away its way
				...(store.kind === 'diagram' ? [{ id: 'node-remove', label: isGroup ? 'Delete group' : 'Remove node', kind: 'danger', act: () => (editor.removeAsk ? editor.removeAsk() : change(() => store.nodeRemove(nodeId, positionGet))) }] : []),
			] });
			model.view = { type: 'detail', sectionList };
			return model;
		}
		case 'row': {
			if (!schema) return model;
			if (display.isRowDisplay) {
				model.view = rowDisplayViewBuild();
				return model;
			}
			if (display.view === 'list') {
				model.view = {
					type: 'list', id: 'rows', label: `${schema.labelRowPlural} (${rows.length})`,
					itemList: rows.map(item => {
						const name = rowNameGet(item, schema);
						const badge = schema.kind === 'dataverse' ? [item.key, item.type].filter(Boolean).join(' · ') : '';
						const sub = schema.kind === 'dataverse' ? String(item.nameLogical || item.id) : schema.kind === 'resource' ? String(item.value ?? '') : schema.fieldList.slice(1).map(definition => item[definition.id]).filter(Boolean).join(' · ');
						return { id: item.id, name, badge, sub, isSelected: display.rowId === item.id, path: selectionPathBuild(nodeId, { rowId: item.id }), isRemovable: true, removeReason: '' };
					}),
					isReorderable: rows.length > 1, reorderReason: rows.length > 1 ? '' : `One ${labelRowLower} cannot be reordered.`,
					move: (indexFrom, indexTo) => change(() => store.rowMove(nodeId, rows[indexFrom]?.id, indexTo)),
					remove: id => change(() => store.rowRemove(nodeId, id, positionGet)),
					add: rowInsertAction('row-add', `Add ${labelRowLower}`),
					actionList: [{ id: 'row-display', label: 'Shown when reading', act: () => editor.navigate([{ kind: 'node', id: nodeId }, { kind: 'rowDisplay' }]) }],
					note: rows.length ? '' : `No ${schema.labelRowPlural.toLowerCase()} yet.`,
					sectionList: [],
				};
				return model;
			}
			const sectionList = [];
			sectionList.push({ id: 'row', label: schema.labelRow, propertyList: [...schema.fieldList, ...schema.rowPropertyList].map(definition => propertyOf(definition, row, (id, value) => store.fieldSet(nodeId, row.id, id, value))), actionList: [] });
			const handles = handleSection(cardRowAnchorBuild(schema, row.id), 'Handles', schema.isRowHandleAllowed?.(node.data) ?? true);
			if (handles) sectionList.push(handles);
			const viewShown = store.cardViewGet(nodeId);
			const isRowShown = !viewShown.rowDisplay || cardRowDisplayIdListOf(viewShown.rowDisplay).includes(row.id);
			const hideReason = store.rowHideReasonGet(nodeId, row.id);
			if (viewShown.mode === 'plain') sectionList.push({ id: 'row-display', label: 'When reading', propertyList: [
				{ id: 'isShown', label: 'Shown', kind: 'bool', value: isRowShown, isReadOnly: isRowShown && Boolean(hideReason), set: value => change(() => store.rowShownSet(nodeId, row.id, value)) },
			], note: isRowShown ? hideReason : '', actionList: [
				{ id: 'break-after', label: 'Insert row break below', isDisabled: !isRowShown || !store.rowDisplayCurrentGet(nodeId).includes(row.id) || Boolean(store.rowBreakInsertReasonGet(nodeId, store.rowDisplayCurrentGet(nodeId).indexOf(row.id) + 1)), reason: isRowShown ? store.rowBreakInsertReasonGet(nodeId, store.rowDisplayCurrentGet(nodeId).indexOf(row.id) + 1) : 'This row is not shown.', act: () => change(() => store.rowBreakInsert(nodeId, { afterRowId: row.id }) !== null) },
			] });
			sectionList.push({ id: 'row-actions', label: '', propertyList: [], actionList: [
				rowInsertAction('insert-above', 'Insert above', rowIndex),
				rowInsertAction('insert-below', 'Insert below', rowIndex + 1),
				{ id: 'move-up', label: 'Move up', isDisabled: rowIndex <= 0, reason: 'Already first.', act: () => change(() => store.rowMove(nodeId, row.id, rowIndex - 1)) },
				{ id: 'move-down', label: 'Move down', isDisabled: rowIndex >= rows.length - 1, reason: 'Already last.', act: () => change(() => store.rowMove(nodeId, row.id, rowIndex + 1)) },
				{ id: 'row-remove', label: `Remove ${labelRowLower}`, kind: 'danger', act: () => change(() => store.rowRemove(nodeId, row.id, positionGet)) },
			] });
			model.view = { type: 'detail', sectionList };
			return model;
		}
		case 'column': {
			if (!schema) return model;
			if (display.view === 'list') {
				model.view = {
					type: 'list', id: 'fields', label: `${schema.labelFieldPlural} (${schema.fieldList.length})`,
					itemList: schema.fieldList.map(item => ({ id: item.id, name: item.label, badge: item.kind === 'enum' ? 'choice' : '', sub: item.id, isSelected: display.fieldId === item.id, path: selectionPathBuild(nodeId, { fieldId: item.id }), isRemovable: !isFieldListFixed && schema.fieldList.length > 1, removeReason: isFieldListFixed ? reasonFieldListFixed : `A ${schema.labelNode.toLowerCase()} keeps at least one ${labelFieldLower}.` })),
					isReorderable: !isFieldListFixed && schema.fieldList.length > 1, reorderReason: isFieldListFixed ? reasonFieldListFixed : `One ${labelFieldLower} cannot be reordered.`,
					move: (indexFrom, indexTo) => change(() => store.columnMove(nodeId, schema.fieldList[indexFrom]?.id, indexTo)),
					remove: id => change(() => store.columnRemove(nodeId, id)),
					add: columnInsertAction('column-add', `Add ${labelFieldLower}`),
					note: isFieldListFixed ? reasonFieldListFixed : '',
					sectionList: [],
				};
				return model;
			}
			model.view = { type: 'detail', sectionList: [
				{ id: 'column', label: schema.labelField, note: isFieldListFixed ? reasonFieldListFixed : '', propertyList: [
					{ id: 'label', label: 'Label', kind: 'text', value: field.label, isReadOnly: isFieldListFixed, set: value => change(() => store.columnLabelSet(nodeId, field.id, value)) },
					{ id: 'id', label: 'Id', kind: 'text', value: field.id, isReadOnly: true, set: () => false },
				], actionList: [] },
				{ id: 'column-actions', label: '', propertyList: [], actionList: [
					columnInsertAction('insert-left', 'Insert left', fieldIndex),
					columnInsertAction('insert-right', 'Insert right', fieldIndex + 1),
					{ id: 'move-left', label: 'Move left', isDisabled: isFieldListFixed || fieldIndex <= 0, reason: isFieldListFixed ? reasonFieldListFixed : 'Already first.', act: () => change(() => store.columnMove(nodeId, field.id, fieldIndex - 1)) },
					{ id: 'move-right', label: 'Move right', isDisabled: isFieldListFixed || fieldIndex >= schema.fieldList.length - 1, reason: isFieldListFixed ? reasonFieldListFixed : 'Already last.', act: () => change(() => store.columnMove(nodeId, field.id, fieldIndex + 1)) },
					{ id: 'column-remove', label: `Remove ${labelFieldLower}`, kind: 'danger', isDisabled: isFieldListFixed, reason: reasonFieldListFixed, act: () => change(() => store.columnRemove(nodeId, field.id)) },
				] },
			] };
			return model;
		}
		case 'cell': {
			if (!schema || !row || !field) return model;
			model.view = { type: 'detail', sectionList: [{ id: 'cell', label: 'Cell', propertyList: [
				{ id: 'row', label: schema.labelRow, kind: 'text', value: rowNameGet(row, schema), isReadOnly: true, set: () => false },
				{ id: 'column', label: schema.labelField, kind: 'text', value: field.label, isReadOnly: true, set: () => false },
				propertyOf({ ...field, label: 'Value' }, row, (id, value) => store.fieldSet(nodeId, row.id, id, value)),
			], actionList: [] }] };
			return model;
		}
		case 'line': {
			if (display.view === 'list' && !display.isAnchors) {
				const lineList = store.nodeLineListGet(nodeId);
				const endName = endpoint => endpointIsDangling(endpoint) ? 'free end' : endpoint.nodeId === nodeId ? endpoint.handleId : String(store.nodeGet(endpoint.nodeId)?.data?.name ?? endpoint.nodeId);
				model.view = {
					type: 'list', id: 'lines', label: `Lines (${lineList.length})`,
					itemList: lineList.map(item => ({ id: item.id, name: String(item.label?.text || item.id), badge: item.label?.text ? item.id : '', sub: `${endName(item.source)} → ${endName(item.target)}`, isSelected: display.connectionId === item.id, path: selectionPathBuild(nodeId, { connectionId: item.id }), isRemovable: true, removeReason: '' })),
					isReorderable: false, reorderReason: 'Lines have no order.',
					move: () => false,
					remove: id => change(() => store.connectionRemove(id)),
					add: null,
					note: lineList.length ? 'Click a handle of the card to step through its lines.' : 'Drag from a handle of the card to draw a line.',
					sectionList: [],
				};
				return model;
			}
			model.view = lineViewBuild(connection);
			return model;
		}
		case 'handle': {
			model.view = handleViewBuild();
			return model;
		}
		default:
			return model;
	}
}

// the edit card of a draft whose structure is given: what is focused, with the values of it that
// may change, and those its data declares to say (a setting only shown). A row lists its fields
// and properties; a node its properties; a line, the two things it joins and its removal. A node or
// a line whose card the host draws (nodeCardGet, lineCardGet): the host's card
function cardModelFixedBuild(editor) {
	const { store } = editor;
	const display = store.display;
	const change = operation => { let result = false; editor.change(() => { result = operation(); }); return result; };
	const node = display.nodeId ? store.nodeGet(display.nodeId) : undefined;
	const connection = display.connectionId ? store.connectionGet(display.connectionId) : undefined;
	const propertyOf = (definition, item, rowId) => {
		const isEditable = store.fieldIsEditable(node.id, rowId, definition.id);
		const value = item?.[definition.id] ?? (definition.kind === 'bool' ? false : '');
		const valueLabels = fieldValueLabelsOf(definition, item);
		return {
			id: definition.id, label: definition.label, kind: definition.kind, value: definition.kind === 'enum' && !isEditable ? valueLabels?.[value] ?? value : value,
			...(definition.kind === 'enum' && !isEditable ? { kind: 'text' } : {}),
			values: fieldValuesOf(definition, item), valueLabels, isSearchable: definition.isSearchable, isMultiline: definition.isMultiline,
			min: definition.min, max: definition.max, step: definition.step, placeholder: definition.placeholder, isReadOnly: !isEditable,
			set: next => change(() => store.fieldSet(node.id, rowId, definition.id, next)),
		};
	};
	// a value is listed where it may change, or where the data of the node declared it to be said
	const propertyListOf = (definitionList, item, rowId) => definitionList.filter(definition => definition.isDeclared || store.fieldIsEditable(node.id, rowId, definition.id)).map(definition => propertyOf(definition, item, rowId));
	// a card only where something can be done: a value changed, an action taken
	const modelOf = (title, kindLabel, sectionList) => (sectionList.some(section => section.propertyList.some(property => !property.isReadOnly) || section.actionList.length) ? { title, kindLabel, tabList: [], tabId: null, segmentList: [], view: { type: 'detail', sectionList } } : null);
	if (connection && !display.rowId) {
		// a line whose card the host draws: its words and its fields are the host's, beside the line
		// (card-diagram-impl.md#the-card-of-a-line-drawn-by-the-host)
		const host = editor.lineCardGet?.(connection);
		if (host) return { title: String(host.title ?? connection.label?.text ?? connection.id), kindLabel: host.kindLabel ?? 'Line', tabList: [], tabId: null, segmentList: [], view: { type: 'host', width: host.width, render: host.render } };
		const endText = endpoint => {
			if (endpointIsDangling(endpoint)) return 'free';
			const endNode = store.nodeGet(endpoint.nodeId);
			const rowId = store.handleRowIdGet(endpoint.nodeId, endpoint.handleId);
			const row = rowId ? store.rowGet(endpoint.nodeId, rowId) : undefined;
			const nodeName = String(endNode?.data?.name ?? endNode?.data?.title ?? endNode?.data?.label ?? endpoint.nodeId);
			return row ? `${nodeName} / ${rowNameGet(row, store.schemaGet(endpoint.nodeId))}` : nodeName;
		};
		// a line is called by the two things it joins: the rows where it ends on rows, else the nodes
		const endShort = endpoint => endText(endpoint).split(' / ').pop();
		return modelOf(String(connection.label?.text || `${endShort(connection.source)} → ${endShort(connection.target)}`), 'Line', [{ id: 'line', label: '', note: 'Drag an end of the line to another handle to move it; let it go off a handle to take the line away.', propertyList: [
			{ id: 'source', label: 'From', kind: 'text', value: endText(connection.source), isReadOnly: true, set: () => false },
			{ id: 'target', label: 'To', kind: 'text', value: endText(connection.target), isReadOnly: true, set: () => false },
		], actionList: [{ id: 'connection-remove', label: 'Remove line', kind: 'danger', act: () => change(() => store.connectionRemove(connection.id)) }] }]);
	}
	if (!node) return null;
	// a node whose card the host draws (config.nodeCardGet), as a line's: what the node stands for is the
	// host's to change, its words and its fields beside the node (card-diagram-impl.md#the-card-of-a-line-drawn-by-the-host)
	const hostNode = display.rowId ? null : editor.nodeCardGet?.(node);
	if (hostNode) return { title: String(hostNode.title ?? node.data?.title ?? node.data?.name ?? node.id), kindLabel: hostNode.kindLabel ?? '', tabList: [], tabId: null, segmentList: [], view: { type: 'host', width: hostNode.width, render: hostNode.render } };
	const schema = cardSchemaGet(node, store.registry);
	const row = display.rowId && schema ? store.rowsGet(node).find(item => item.id === display.rowId) : undefined;
	if (row) return modelOf(rowNameGet(row, schema) || row.id, schema.labelRow, [{ id: 'row', label: '', propertyList: propertyListOf([...schema.fieldList, ...schema.rowPropertyList], row, row.id), actionList: [] }]);
	// a card is called by its name; what is not a card (a label, a mark) by its words
	const title = schema ? node.data.name : node.data.title ?? node.data.label ?? node.data.name ?? node.data.text;
	return modelOf(String(title ?? node.id), schema?.labelNode ?? '', [{ id: 'node', label: '', propertyList: propertyListOf(nodePropertyListGet(node, store.registry), node.data, null), actionList: [] }]);
}
