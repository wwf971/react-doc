import { LABEL_ORIENTATION_LIST, routeNormalize, routeTypeHasAnchors } from './DiagramRoute.js';
import { CONTAIN_FOOTER_HEIGHT, containFooterRead } from './DiagramContainFooter.js';
import { CARD_FOOTER_ANCHOR } from './TableCardSchema.js';
import { nodeStyleRead } from './DiagramNodeStyle.js';
import { nodeSizeModeListOf, nodeSizeModeOf } from './DiagramNodeResize.js';
import { depthRead } from './DiagramDepth.js';
import { selectDataNormalize } from './DiagramSelect.js';
import { nodePendingRead } from './DiagramNodePending.js';

const sides = ['left', 'right', 'top', 'bottom'];
const lineTypes = ['straight', 'bezier', 'step', 'smoothstep', 'polyline'];
const markerTypes = ['none', 'arrow', 'arrowClosed'];
const attachPolicies = ['single', 'multiple'];
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);

function mapping(value, field) {
	if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${field} must be a mapping.`);
	return value;
}

function text(value, field) {
	if (typeof value !== 'string' || !value.trim()) throw new Error(`${field} must be a non-empty string.`);
	return value;
}

function number(value, field, min = -Infinity) {
	if (typeof value !== 'number' || !Number.isFinite(value) || value < min) throw new Error(`${field} must be finite and >= ${min}.`);
	return value;
}

function dimension(value, field) {
	if (value === undefined || value === 'auto') return 'auto';
	if (number(value, field, 0) === 0) throw new Error(`${field} must be positive.`);
	return value;
}

function point(value, field) {
	mapping(value, field);
	return { x: number(value.x, `${field}.x`), y: number(value.y, `${field}.y`) };
}

function list(value, field) {
	if (!Array.isArray(value)) throw new Error(`${field} must be a list.`);
	return value;
}

function unique(items, field) {
	const result = new Map();
	for (const item of items) {
		text(item.id, `${field}.id`);
		if (result.has(item.id)) throw new Error(`${field}: duplicate id "${item.id}".`);
		result.set(item.id, item);
	}
	return result;
}

// What draws a node and what the diagram may assume about it (anchors,
// default size, the normalization of its data): the contract of its kind in
// the node registry of the component (node-registry.js), or, for a
// registered component, its expose.visualizationNode
// (card-diagram-impl.md#nodes-and-renderers).
function rendererRead(value, field, placement, resolve, registry) {
	mapping(value, field);
	if (own(value, 'type') === own(value, 'component')) throw new Error(`${field} requires exactly one of type or component.`);
	if (value.component !== undefined) {
		text(value.component, `${field}.component`);
		const contract = resolve?.(value.component, placement);
		if (!contract) throw new Error(`${field}: component "${value.component}" must expose ${placement}.`);
		return { renderer: { component: value.component }, contract };
	}
	const type = text(value.type, `${field}.type`);
	if (placement === 'visualizationEdge') {
		if (!lineTypes.includes(type)) throw new Error(`${field}: unknown line type "${type}".`);
		return { renderer: { type }, contract: {} };
	}
	const contract = registry?.kindByType[type]?.contract;
	if (!contract) throw new Error(`${field}: unknown node type "${type}" (this diagram knows: ${(registry?.kindList ?? []).map(kind => kind.type).join(', ') || 'none'}).`);
	return { renderer: { type }, contract };
}

// the anchors of a node: the parts of it a node handle may stand on, each with the sides it offers.
// What its kind offers (contract.anchorListGet), its body always (every side), and the footer of a
// card (a kind with a schema): the part a line leaving its bottom leaves from (handleAnchorDrawnOf),
// drawn when it says so or a handle stands on it. data: normalized by the kind
function anchorListBuild(contract, data, isCard, id) {
	if (typeof contract.anchorListGet !== 'function') throw new Error(`${id}: renderer requires anchorListGet.`);
	const anchors = [...list(contract.anchorListGet(data), `${id}.anchors`)];
	const anchorsById = unique(anchors, `${id}.anchors`);
	if (!anchorsById.has('body')) anchors.push({ id: 'body', sideList: sides });
	if (isCard && !anchorsById.has(CARD_FOOTER_ANCHOR)) anchors.push({ id: CARD_FOOTER_ANCHOR, sideList: ['left', 'right', 'bottom'] });
	for (const anchor of anchors) {
		if (!Array.isArray(anchor.sideList) || !anchor.sideList.length || anchor.sideList.some(side => !sides.includes(side))) throw new Error(`${id}: invalid sides for anchor "${anchor.id}".`);
	}
	return anchors;
}

// the anchors of a node as written (the raw node of a draft), read as validation reads them: [] when
// its renderer is not known here (DiagramNodeHandle.js: the parts a handle is put on in the editor)
export function nodeAnchorListOf(node, registry, resolve) {
	try {
		const { renderer, contract } = rendererRead(node?.renderer, 'renderer', 'visualizationNode', resolve, registry);
		const data = contract.dataNormalize ? contract.dataNormalize(node.data ?? {}) : node.data ?? {};
		return anchorListBuild(contract, data, Boolean(renderer.type && registry?.kindByType[renderer.type]?.schema), node.id ?? 'node');
	} catch {
		return [];
	}
}

export function viewportNormalize(value = {}, height = 620) {
	mapping(value, 'viewport');
	if (['x', 'y', 'zoomRange'].some(key => own(value, key))) throw new Error('Use viewport.view for the camera and viewport.zoom for zoom limits.');
	const size = mapping(value.size ?? {}, 'viewport.size');
	const zoom = mapping(value.zoom ?? {}, 'viewport.zoom');
	const min = number(zoom.min ?? 0.15, 'viewport.zoom.min', Number.MIN_VALUE);
	const max = number(zoom.max ?? 2.5, 'viewport.zoom.max', min);
	const view = value.view === undefined || value.view === 'auto' ? 'auto' : {
		...point(value.view, 'viewport.view'),
		zoom: number(value.view.zoom, 'viewport.view.zoom', min),
	};
	if (view !== 'auto' && view.zoom > max) throw new Error('viewport.view.zoom exceeds viewport.zoom.max.');
	let range = 'auto';
	if (value.range !== undefined && value.range !== 'auto') {
		mapping(value.range, 'viewport.range');
		range = {};
		for (const axis of ['x', 'y']) {
			const bounds = list(value.range[axis], `viewport.range.${axis}`);
			if (bounds.length !== 2) throw new Error(`viewport.range.${axis} needs [min, max].`);
			range[axis] = [number(bounds[0], axis), number(bounds[1], axis, bounds[0])];
		}
		if (view !== 'auto' && (view.x < range.x[0] || view.x > range.x[1] || view.y < range.y[0] || view.y > range.y[1])) throw new Error('viewport.view translation is outside viewport.range.');
	}
	if (value.isMiniMapVisible !== undefined && typeof value.isMiniMapVisible !== 'boolean') throw new Error('viewport.isMiniMapVisible must be boolean.');
	// the features this viewport offers for editing (node-registry.js: feature): a layer is not
	// there for an author unless the viewport says so
	const featureList = value.featureList === undefined ? [] : list(value.featureList, 'viewport.featureList').map(item => text(item, 'viewport.featureList'));
	return { size: { width: dimension(size.width, 'viewport.size.width'), height: dimension(size.height ?? height, 'viewport.size.height') }, view, range, zoom: { min, max }, isMiniMapVisible: value.isMiniMapVisible ?? false, featureList };
}

// the ER grammar written before `version: 1` (tables and relationships),
// converted in memory (card-diagram-impl.md#existing-er-data). its tables become
// Dataverse kinds, so it reads only in a component whose registry has them
export function diagramLegacyConvert(value, height = 620) {
	const nodes = list(value.tables, 'tables').map((table, index) => {
		const { position, kind, ...data } = table;
		return {
			id: table.id,
			renderer: { type: kind === 'choice' ? 'dataverse-choice' : 'dataverse-table' },
			position: { x: position?.x ?? (index % 2) * 520, y: position?.y ?? Math.floor(index / 2) * 440 },
			data,
			handles: [],
		};
	});
	const nodesById = unique(nodes, 'tables');
	const handles = new Map();
	const endpoint = (valueEndpoint, role, sideDefault) => {
		const node = nodesById.get(valueEndpoint?.tableId);
		if (!node) throw new Error(`Unknown table "${valueEndpoint?.tableId}".`);
		const side = valueEndpoint.side ?? sideDefault;
		const key = JSON.stringify([node.id, valueEndpoint.columnId, role, side]);
		if (!handles.has(key)) {
			const handle = { id: `handle-${node.handles.length + 1}`, direction: role, anchor: { target: node.renderer.type === 'dataverse-choice' ? 'header' : `column/${valueEndpoint.columnId}`, side } };
			node.handles.push(handle);
			handles.set(key, handle.id);
		}
		return { nodeId: node.id, handleId: handles.get(key) };
	};
	const connections = list(value.relationships ?? [], 'relationships').map(relationship => {
		const isForward = (nodesById.get(relationship.source?.tableId)?.position.x ?? 0) <= (nodesById.get(relationship.target?.tableId)?.position.x ?? 0);
		return { id: relationship.id, source: endpoint(relationship.source, 'out', isForward ? 'right' : 'left'), target: endpoint(relationship.target, 'in', isForward ? 'left' : 'right'), ...(relationship.label ? { label: { text: String(relationship.label) } } : {}) };
	});
	return { version: 1, viewport: { size: { height } }, nodes, connections };
}

// an endpoint of a connection: attached to a handle, or dangling at a
// position of the canvas (card-diagram-impl.md#connections)
export function endpointIsDangling(endpoint) {
	return Boolean(endpoint) && endpoint.position !== undefined;
}

// what an end of a line is attached to, for the rule of lines on top of each other
// (routeOverlapPairGet): its node and handle
export function endpointKeyOf(endpoint) {
	if (!endpoint || endpointIsDangling(endpoint)) return '';
	return `${endpoint.nodeId}/${endpoint.handleId}`;
}

export function endpointRead(value, field) {
	mapping(value, field);
	if (own(value, 'position')) {
		if (own(value, 'nodeId') || own(value, 'handleId')) throw new Error(`${field}: a dangling endpoint has a position only.`);
		return { position: point(value.position, `${field}.position`) };
	}
	return { nodeId: text(value.nodeId, `${field}.nodeId`), handleId: text(value.handleId, `${field}.handleId`) };
}

export function handleRoleAccepts(handle, role) {
	return handle.direction === 'both' || handle.direction === (role === 'source' ? 'out' : 'in');
}

// the authored diagram, validated and resolved. registry: the node registry
// of the component (node-registry.js); resolve(name, placement): the
// exposure of a registered component, for renderer.component
export function diagramNormalize(input, registry, resolve, height = 620) {
	mapping(input, 'diagram');
	const isLegacy = input.version === undefined && own(input, 'tables');
	if (isLegacy && (own(input, 'nodes') || own(input, 'connections'))) throw new Error('Mixed diagram grammars.');
	const value = isLegacy ? diagramLegacyConvert(input, height) : input;
	if (value.version !== 1 || own(value, 'tables') || own(value, 'relationships')) throw new Error('Use version: 1 with nodes and connections.');
	if (own(value, 'zoomRange')) throw new Error('Use viewport.zoom instead of zoomRange.');
	const defaults = mapping(value.defaults ?? {}, 'defaults');
	const layout = mapping(defaults.layout ?? {}, 'defaults.layout');
	if ((layout.type ?? 'grid') !== 'grid') throw new Error('Only grid layout is supported.');
	const columns = number(layout.columns ?? 2, 'layout.columns', 1);
	if (!Number.isInteger(columns)) throw new Error('layout.columns must be an integer.');
	const gap = mapping(layout.gap ?? {}, 'layout.gap');
	const layoutResolved = { columns, gap: { x: number(gap.x ?? 110, 'gap.x', 0), y: number(gap.y ?? 60, 'gap.y', 0) } };
	// a diagram written when a node could be drawn as a mark by a display of its own: a mark is now a
	// kind (card-diagram-impl.md#marks), so the field would be read as nothing
	if (own(defaults, 'node')) throw new Error('defaults.node is not read: a node is drawn as its kind, and a mark is a kind of its own.');
	const nodeAllList = list(value.nodes, 'nodes').map(nodeGiven => {
		mapping(nodeGiven, 'node');
		const id = text(nodeGiven.id, 'node.id');
		// a node its holder is making and has not seen made (DiagramNodePending.js): its state checked
		const node = nodeGiven.pending === undefined ? nodeGiven : { ...nodeGiven, pending: nodePendingRead(nodeGiven.pending, id) };
		if (id.startsWith('~')) throw new Error(`${id}: node ids starting with "~" are reserved.`);
		if (node.isPositionLocked !== undefined && typeof node.isPositionLocked !== 'boolean') throw new Error(`${id}.isPositionLocked must be boolean.`);
		if (node.isPositionLocked && (!node.position || node.position === 'auto')) throw new Error(`${id}: a locked node requires an explicit position.`);
		if (node.pin !== undefined && !NODE_PIN_LIST.includes(node.pin)) throw new Error(`${id}.pin is one of ${NODE_PIN_LIST.join(', ')}.`);
		if (node.pin !== undefined && node.around !== undefined) throw new Error(`${id}: a node pinned to the viewport is drawn around nothing.`);
		const { renderer, contract } = rendererRead(node.renderer, `${id}.renderer`, 'visualizationNode', resolve, registry);
		const dataInput = mapping(node.data ?? {}, `${id}.data`);
		const data = mapping(contract.dataNormalize ? contract.dataNormalize(dataInput) : dataInput, `${id}.data`);
		// its depth (DiagramDepth.js): what it is drawn over and under; 0 when absent
		depthRead(node.depth, id);
		// its colors (DiagramNodeStyle.js): the keys its kind draws
		nodeStyleRead(node.style, id, renderer.type ? registry?.kindByType[renderer.type] : undefined, renderer.type ?? renderer.component);
		const isCard = Boolean(renderer.type && registry?.kindByType[renderer.type]?.schema);
		const anchors = anchorListBuild(contract, data, isCard, id);
		const anchorsById = new Map(anchors.map(anchor => [anchor.id, anchor]));
		if (own(node, 'display')) throw new Error(`${id}.display is not read: a node is drawn as its kind, and a mark is a kind of its own.`);
		const size = mapping(node.size ?? {}, `${id}.size`);
		const sizeResolved = { width: dimension(size.width, `${id}.width`), height: dimension(size.height, `${id}.height`) };
		const sizeDefault = { width: 220, height: 100, ...contract.sizeDefault };
		// a kind whose lines to the card as a whole end on another part of it (handleAnchorDrawnOf)
		const anchorSideDrawn = contract.anchorSideDrawn ? { anchorSideDrawn: contract.anchorSideDrawn } : {};
		const anchorBottomDrawn = isCard ? { anchorBottomDrawn: CARD_FOOTER_ANCHOR } : {};
		const anchorBodyDrawn = contract.anchorBodyDrawn ? { anchorBodyDrawn: contract.anchorBodyDrawn } : {};
		// a kind as wide as what it says, when no width is written
		const widthFit = contract.isWidthFit && sizeResolved.width === 'auto' ? { isWidthFit: true } : {};
		// a kind listing its size modes takes its box in one of them (DiagramNodeResize.js)
		const sizeModeList = nodeSizeModeListOf(contract);
		if (sizeModeList.length && !sizeModeList.some(mode => mode.id === nodeSizeModeOf({ size: sizeResolved }))) {
			throw new Error(`${id}: the size of a ${renderer.type ?? renderer.component} node is ${sizeModeList.map(mode => `${mode.sizeText} (${mode.label.toLowerCase()})`).join(' or ')}.`);
		}
		for (const axis of ['width', 'height']) {
			number(sizeDefault[axis], `${id}.sizeDefault.${axis}`, Number.MIN_VALUE);
			if (sizeResolved[axis] !== 'auto' && contract.sizeMin?.[axis] && sizeResolved[axis] < contract.sizeMin[axis]) throw new Error(`${id}.${axis} is smaller than renderer minimum.`);
		}
		const handles = list(node.handles ?? [], `${id}.handles`).map(handle => {
			text(handle.id, `${id}.handle.id`);
			if (!['in', 'out', 'both'].includes(handle.direction)) throw new Error(`${id}.${handle.id}: direction must be in, out, or both.`);
			const anchorInput = mapping(handle.anchor, `${id}.${handle.id}.anchor`);
			const anchor = renderer.type === 'dataverse-choice' && anchorInput.target?.startsWith('column/') && anchorsById.has(anchorInput.target)
				? { target: 'header', side: 'left', offset: 0.5 }
				: anchorInput;
			const target = anchor.target ?? 'body';
			const definition = anchors.find(item => item.id === target);
			if (!definition?.sideList.includes(anchor.side)) throw new Error(`${id}.${handle.id}: unknown anchor or unsupported side.`);
			const offset = number(anchor.offset ?? 0.5, `${id}.${handle.id}.offset`, 0);
			if (offset > 1) throw new Error(`${id}.${handle.id}: offset exceeds 1.`);
			const attachPolicy = handle.attachPolicy ?? 'multiple';
			if (!attachPolicies.includes(attachPolicy)) throw new Error(`${id}.${handle.id}: attachPolicy must be single or multiple.`);
			if (handle.isMarkerHidden !== undefined && typeof handle.isMarkerHidden !== 'boolean') throw new Error(`${id}.${handle.id}: isMarkerHidden must be true or false.`);
			return { ...handle, attachPolicy, anchor: { target, side: anchor.side, offset } };
		});
		unique(handles, `${id}.handles`);
		// a group (a kind holding others by membership: card-diagram-impl.md#groups): the nodes it holds
		// (group.nodeIdList), a group among them too. Its box by its size mode: around what it holds (fit:
		// no size written, the box derived as a background drawn around others is, its place too), or a
		// box of its own (box: a size, and a place, written; what it holds may lie partly or wholly out of
		// it). Its nodes keep their own places: the group moves them, never places them
		if (node.group !== undefined || contract.isGroup === true) {
			if (contract.isGroup !== true) throw new Error(`${id}: only a group holds other nodes as a group (group).`);
			if (node.around !== undefined || node.contain !== undefined) throw new Error(`${id}: a group is drawn around nothing and holds nothing in place.`);
			const group = groupRead(node.group ?? {}, id);
			const isFit = sizeResolved.width === 'auto' && sizeResolved.height === 'auto';
			if (isFit && group.nodeIdList.length === 0) throw new Error(`${id}: a group around what it holds holds at least one node (or has a box of its own: a size).`);
			const position = isFit || node.position === undefined || node.position === 'auto' ? 'auto' : point(node.position, `${id}.position`);
			return { ...node, id, renderer, data, anchors, handles, group: { ...group, isFit }, size: isFit ? { width: 1, height: 1 } : sizeResolved, sizeDefault, position };
		}
		// a background around other nodes: where it is and how large is theirs (diagramPlacesGet)
		if (node.around !== undefined) {
			if (contract.isBackground !== true) throw new Error(`${id}: only a background (a color block) is drawn around other nodes.`);
			return { ...node, id, renderer, data, anchors, handles, isBackground: true, around: aroundRead(node.around, id), size: { width: 1, height: 1 }, sizeDefault, position: { x: 0, y: 0 } };
		}
		// a container (a kind laying out others: card-diagram-impl.md#a-container): the nodes it holds in
		// place, in their order, how its kind lays them out, and its footer (DiagramContainFooter.js),
		// whose room the bottom inset of its layout keeps, whatever the layout
		let contain = {};
		if (node.contain !== undefined) {
			if (typeof contract.containLayoutOf !== 'function') throw new Error(`${id}: only a container (a stack) holds other nodes (contain).`);
			const containInput = mapping(node.contain, `${id}.contain`);
			const nodeIdList = list(containInput.nodeIdList ?? [], `${id}.contain.nodeIdList`).map((idOther) => text(idOther, `${id}.contain.nodeIdList`));
			if (nodeIdList.includes(id)) throw new Error(`${id}.contain cannot name the node itself.`);
			if (new Set(nodeIdList).size !== nodeIdList.length) throw new Error(`${id}.contain names a node twice.`);
			const footer = containFooterRead(containInput.footer, id);
			const layout = containLayoutRead(contract.containLayoutOf(data), id);
			contain = { contain: { nodeIdList, footer, layout: footer ? { ...layout, inset: { ...layout.inset, bottom: layout.inset.bottom + layout.footerHeight } } : layout } };
		}
		return { ...node, id, renderer, data, anchors, handles, isBackground: contract.isBackground === true, size: sizeResolved, sizeDefault, ...widthFit, ...anchorSideDrawn, ...anchorBottomDrawn, ...anchorBodyDrawn, ...contain, position: node.position === undefined || node.position === 'auto' ? 'auto' : point(node.position, `${id}.position`) };
	});
	// a node pinned to a corner of the viewport (a legend) is not on the canvas: it stays in its
	// corner while the camera moves, takes no line and has no place in a layout or in the bounds of
	// the diagram (pinList, drawn by DiagramPinLayer)
	const nodes = nodeAllList.filter(node => node.pin === undefined);
	const pinList = nodeAllList.filter(node => node.pin !== undefined);
	unique(nodeAllList, 'nodes');
	const nodesById = unique(nodes, 'nodes');
	for (const node of nodes) {
		for (const idOther of node.around?.nodeIdList ?? []) {
			const other = nodesById.get(idOther);
			if (!other) throw new Error(`${node.id}.around names ${idOther}, which is not a node.`);
			if (other.around) throw new Error(`${node.id}.around names ${idOther}, which is itself around other nodes.`);
		}
	}
	containCheck(nodes, nodesById);
	groupCheck(nodes, nodesById);
	holdCheck(nodes, nodesById);
	const connectionDefault = mapping(defaults.connection ?? {}, 'defaults.connection');
	if (['id', 'source', 'target'].some(key => own(connectionDefault, key))) throw new Error('Connection defaults cannot contain identity or endpoints.');
	const countByHandle = new Map();
	const connections = list(value.connections ?? [], 'connections').map(connection => {
		const id = text(connection.id, 'connection.id');
		const { renderer, contract } = rendererRead(connection.renderer ?? connectionDefault.renderer ?? { type: 'smoothstep' }, `${id}.renderer`, 'visualizationEdge', resolve, registry);
		const endpoints = {};
		for (const role of ['source', 'target']) {
			const endpoint = endpointRead(connection[role], `${id}.${role}`);
			endpoints[role] = endpoint;
			if (endpointIsDangling(endpoint)) continue;
			const handle = nodesById.get(endpoint.nodeId)?.handles.find(item => item.id === endpoint.handleId);
			if (!handle || !handleRoleAccepts(handle, role)) throw new Error(`${id}.${role}: missing or incompatible handle.`);
			const key = `${endpoint.nodeId}/${endpoint.handleId}`;
			countByHandle.set(key, (countByHandle.get(key) ?? 0) + 1);
			if (handle.attachPolicy === 'single' && countByHandle.get(key) > 1) throw new Error(`${id}.${role}: handle "${endpoint.handleId}" of "${endpoint.nodeId}" accepts one connection.`);
		}
		if (!endpointIsDangling(endpoints.source) && !endpointIsDangling(endpoints.target) && endpoints.source.nodeId === endpoints.target.nodeId && endpoints.source.handleId === endpoints.target.handleId) throw new Error(`${id}: both ends are on the same handle.`);
		const style = { stroke: '#64748b', strokeWidth: 1.5, ...mapping(connectionDefault.style ?? {}, 'default style'), ...mapping(connection.style ?? {}, `${id}.style`) };
		number(style.strokeWidth, `${id}.strokeWidth`, Number.MIN_VALUE);
		text(style.stroke, `${id}.stroke`);
		if (Object.keys(style).some(key => !['stroke', 'strokeWidth', 'strokeDasharray'].includes(key))) throw new Error(`${id}: unsupported line style.`);
		if (style.strokeDasharray !== undefined && !/^\d+(?:\.\d+)?(?:[ ,]+\d+(?:\.\d+)?)*$/.test(String(style.strokeDasharray))) throw new Error(`${id}: invalid strokeDasharray.`);
		const label = { text: '', position: 0.5, ...mapping(connectionDefault.label ?? {}, 'default label'), ...mapping(connection.label ?? {}, `${id}.label`) };
		if (typeof label.text !== 'string' || number(label.position, `${id}.label.position`, 0) > 1) throw new Error(`${id}: invalid label.`);
		// distance: px along the line from its source, read instead of position (a band of labels)
		if (label.distance !== undefined) number(label.distance, `${id}.label.distance`, 0);
		// isPositionSet: its place along the line is the author's, which no arranger changes; absent, it
		// is free, standing where it was written or last placed (card-diagram-impl.md#the-label-of-a-line)
		if (label.isPositionSet !== undefined && typeof label.isPositionSet !== 'boolean') throw new Error(`${id}.label.isPositionSet must be true or false.`);
		// orientation: its words level (horizontal, the default) or turned along the line where they stand
		if (label.orientation !== undefined && !LABEL_ORIENTATION_LIST.includes(label.orientation)) throw new Error(`${id}.label.orientation is one of ${LABEL_ORIENTATION_LIST.join(', ')}.`);
		// drawn as a card label (EdgeLabelCard.jsx): an icon (a word of CARD_ICON_BY_NAME) before its words in a
		// round mark of its tone, a note under them (card-diagram-impl.md#the-label-of-a-line)
		for (const key of ['icon', 'note', 'tone']) if (label[key] !== undefined && typeof label[key] !== 'string') throw new Error(`${id}.label.${key} is a text.`);
		let route = own(connection, 'route') ? connection.route : connectionDefault.route;
		if (route != null) {
			if (renderer.type === 'polyline') list(mapping(route, `${id}.route`).waypoints, `${id}.waypoints`).forEach(item => point(item, `${id}.waypoint`));
			else if (routeTypeHasAnchors(renderer.type)) route = routeNormalize(route, renderer.type, `${id}.route`);
			else if (typeof contract.routeValidate === 'function') contract.routeValidate(route);
			else throw new Error(`${id}: renderer does not accept route data.`);
		}
		// a label is there when the line writes one, its words empty or not: an empty label is kept, a
		// line without one has none (hasLabel); absent words read as ''
		const hasLabel = (own(connection, 'label') && connection.label != null) || Boolean(label.text);
		const result = { ...connectionDefault, ...connection, id, ...endpoints, renderer, style, label, hasLabel, route, data: mapping(connection.data ?? connectionDefault.data ?? {}, `${id}.data`), markerStart: connection.markerStart ?? connectionDefault.markerStart ?? 'none', markerEnd: connection.markerEnd ?? connectionDefault.markerEnd ?? 'arrowClosed', markerScale: connection.markerScale ?? connectionDefault.markerScale ?? 1, isAnimated: connection.isAnimated ?? connectionDefault.isAnimated ?? false };
		if (![result.markerStart, result.markerEnd].every(marker => markerTypes.includes(marker))) throw new Error(`${id}: invalid marker.`);
		// how large its arrowheads are, as a multiple of what every line has (a thin line reaching a lifeline, its arrow seen)
		if (typeof result.markerScale !== 'number' || !(result.markerScale > 0)) throw new Error(`${id}: markerScale is a number above 0.`);
		depthRead(result.depth, id);
		if (typeof result.isAnimated !== 'boolean') throw new Error(`${id}: isAnimated must be boolean.`);
		return result;
	});
	unique(connections, 'connections');
	// what may be selected while editing, how many at once, by which gesture (DiagramSelect.js): a node
	// type it names is one of the registry
	const select = selectDataNormalize(value.select, { typeList: registry?.kindByType ? Object.keys(registry.kindByType) : null });
	const graph = { nodes, pinList, connections, layout: layoutResolved, viewport: viewportNormalize(value.viewport, height), select, featureById: {} };
	// the features of the registry (node-registry.js): each reads the section of the diagram it
	// owns, and may derive nodes and place nodes. The engine knows none of them by name
	for (const feature of registry?.featureList ?? []) {
		const resolved = feature.graphResolve?.(feature.dataKey ? value[feature.dataKey] : undefined, graph, { registry });
		if (!resolved) continue;
		if (resolved.data !== undefined) graph.featureById[feature.id] = resolved.data;
		if (resolved.nodeList?.length) graph.nodes = [...graph.nodes, ...resolved.nodeList];
		if (resolved.placer) graph.layout = { ...graph.layout, placerList: [...(graph.layout.placerList ?? []), resolved.placer] };
	}
	for (const featureId of graph.viewport.featureList) {
		if (!registry?.featureById?.[featureId]) throw new Error(`viewport.featureList: unknown feature "${featureId}" (this diagram knows: ${(registry?.featureList ?? []).map(feature => feature.id).join(', ') || 'none'}).`);
	}
	return graph;
}

// the corners of the viewport a node may be pinned to (node.pin)
export const NODE_PIN_LIST = ['top-right', 'top-left', 'bottom-right', 'bottom-left'];

export function diagramPositionsGet(nodes, layout, measurements = {}) {
	return diagramPlacesGet(nodes, layout, measurements).positions;
}

// the size a placer gave a node (one dimension or both), over what it would be
export function nodeSizePlacedOf(size, sizePlaced) {
	return sizePlaced ? { ...size, ...sizePlaced } : size;
}

// the size of a node as drawn: what is written, else what was measured, else its default
// what a kind says of how it lays out what it holds (contract.containLayoutOf(data)): the room around
// them inside its box (inset: a number for every side, or { top, right, bottom, left }: the top
// holds its title), the gap between two of them, the height of its body holding none
function containLayoutRead(input, id) {
	const value = mapping(input ?? {}, `${id}.contain.layout`);
	const insetInput = value.inset ?? 0;
	const inset = typeof insetInput === 'number'
		? { top: insetInput, right: insetInput, bottom: insetInput, left: insetInput }
		: Object.fromEntries(['top', 'right', 'bottom', 'left'].map((side) => [side, number(insetInput[side] ?? 0, `${id}.contain.inset.${side}`, 0)]));
	const direction = value.direction ?? 'column';
	if (!CONTAIN_DIRECTION_LIST.includes(direction)) throw new Error(`${id}: a container lays out what it holds as ${CONTAIN_DIRECTION_LIST.join(', ')}.`);
	// free: the grid of its columns is where a node with no place written stands
	const columnCount = direction === 'grid' || direction === 'free' ? number(value.columnCount ?? 2, `${id}.contain.columnCount`, 1) : 1;
	if (!Number.isInteger(columnCount)) throw new Error(`${id}: the number of columns of a grid is a whole number.`);
	// footerHeight: the height of its footer, when it has one (its inset at the bottom then grows by it)
	return { direction, columnCount, inset, gap: number(value.gap ?? 8, `${id}.contain.gap`, 0), heightEmpty: number(value.heightEmpty ?? 48, `${id}.contain.heightEmpty`, 0), footerHeight: number(value.footerHeight ?? CONTAIN_FOOTER_HEIGHT, `${id}.contain.footerHeight`, 0) };
}

// how a container lays out what it holds: one under another, side by side, in a grid of columns, or
// freely, each where it is put in the body (card-diagram-impl.md#laid-out-freely)
export const CONTAIN_DIRECTION_LIST = ['column', 'row', 'grid', 'free'];
export const CONTAIN_DIRECTION_FREE = 'free';

// what containers hold: every node named is a node of the diagram, held by one container at most,
// not a background drawn around others, and no container holds itself through another
function containCheck(nodes, nodesById) {
	const containerById = new Map();
	for (const node of nodes) {
		for (const idOther of node.contain?.nodeIdList ?? []) {
			const other = nodesById.get(idOther);
			if (!other) throw new Error(`${node.id}.contain names ${idOther}, which is not a node.`);
			if (other.around) throw new Error(`${node.id}.contain names ${idOther}, which is drawn around other nodes.`);
			if (containerById.has(idOther)) throw new Error(`${idOther} is held by two containers: ${containerById.get(idOther)} and ${node.id}.`);
			containerById.set(idOther, node.id);
		}
	}
	for (const node of nodes) {
		const seen = new Set([node.id]);
		for (let id = containerById.get(node.id); id; id = containerById.get(id)) {
			if (seen.has(id)) throw new Error(`${node.id}: containers hold each other in a circle.`);
			seen.add(id);
		}
	}
}

// what groups hold (card-diagram-impl.md#groups): every node named is a node of the canvas (not one
// pinned to the viewport), in one group at most, and no group holds itself through another; nor is a
// box derived from itself (a background drawn around a group that holds it)
function groupCheck(nodes, nodesById) {
	const groupById = new Map();
	for (const node of nodes) {
		for (const idOther of node.group?.nodeIdList ?? []) {
			if (!nodesById.has(idOther)) throw new Error(`${node.id}.group names ${idOther}, which is not a node on the canvas.`);
			if (groupById.has(idOther)) throw new Error(`${idOther} is in two groups: ${groupById.get(idOther)} and ${node.id}.`);
			groupById.set(idOther, node.id);
		}
	}
	for (const node of nodes) {
		const seen = new Set([node.id]);
		for (let id = groupById.get(node.id); id; id = groupById.get(id)) {
			if (seen.has(id)) throw new Error(`${node.id}: groups hold each other in a circle.`);
			seen.add(id);
		}
	}
	// a box derived from others (around, a group around what it holds) never from itself
	const dependListOf = node => (node.around ? node.around.nodeIdList : node.group?.isFit ? node.group.nodeIdList : []);
	const state = new Map();
	const visit = (node) => {
		if (state.get(node.id) === 'done') return;
		if (state.get(node.id) === 'visiting') throw new Error(`${node.id}: its box is derived from itself, through what it is drawn around or holds.`);
		state.set(node.id, 'visiting');
		for (const idOther of dependListOf(node)) { const other = nodesById.get(idOther); if (other) visit(other); }
		state.set(node.id, 'done');
	};
	for (const node of nodes) visit(node);
}

// what holds what, as one tree (card-diagram-impl.md#holding-things): a node is held by one holding node
// at most, a container (its own space) or a group (no space of its own), never by both; a group stands
// in a container only where the container lays out freely (each where it is put: its members have places
// in its body), never where it arranges what it holds
// the room a group around what it holds keeps when its frame is shown and no padding is written
export const GROUP_FRAME_PADDING = { top: 20, right: 12, bottom: 12, left: 12 };

function holdCheck(nodes, nodesById) {
	const containerOf = diagramContainerMapGet(nodes);
	const groupOf = diagramGroupMapGet(nodes);
	for (const [id, groupId] of groupOf) {
		if (containerOf.has(id)) throw new Error(`${id} is held twice: by the container ${containerOf.get(id)} and the group ${groupId}. A thing is held by one at most.`);
	}
	for (const node of nodes) {
		if (!node.group) continue;
		const containerId = containerOf.get(node.id);
		const container = containerId ? nodesById.get(containerId) : null;
		if (container && container.contain.layout.direction !== CONTAIN_DIRECTION_FREE) {
			throw new Error(`${node.id} is a group in ${containerId}, which arranges what it holds: a group stands only in a container laying out freely (each where it is put).`);
		}
	}
}

// group: { nodeIdList, padding? } of a group: what it holds, and the room around it of a box derived
// from it (a number for every side, or { top, right, bottom, left }, each 0 when absent)
function groupRead(input, id) {
	mapping(input, `${id}.group`);
	const nodeIdList = list(input.nodeIdList ?? [], `${id}.group.nodeIdList`).map((idOther) => text(idOther, `${id}.group.nodeIdList`));
	if (nodeIdList.includes(id)) throw new Error(`${id}.group cannot name the group itself.`);
	if (new Set(nodeIdList).size !== nodeIdList.length) throw new Error(`${id}.group names a node twice.`);
	// its frame drawn while it is read and while it is not selected (card-diagram-impl.md#holding-things):
	// a group is drawn only while selected unless its frame is shown
	if (input.isFrameShown !== undefined && typeof input.isFrameShown !== 'boolean') throw new Error(`${id}.group.isFrameShown must be true or false.`);
	const isFrameShown = input.isFrameShown === true;
	// a frame shown keeps room around what it holds (its name on its top edge), unless a padding is written
	const padding = input.padding === undefined && isFrameShown ? GROUP_FRAME_PADDING : paddingRead(input.padding, `${id}.group.padding`);
	return { nodeIdList, padding, isFrameShown };
}

function paddingRead(input, where) {
	const value = input ?? 0;
	return typeof value === 'number'
		? { top: value, right: value, bottom: value, left: value }
		: Object.fromEntries(['top', 'right', 'bottom', 'left'].map((side) => [side, number(mapping(value, where)[side] ?? 0, `${where}.${side}`, Number.NEGATIVE_INFINITY)]));
}

// the group holding each node: Map nodeId -> groupId
export function diagramGroupMapGet(nodes) {
	const map = new Map();
	for (const node of nodes ?? []) for (const id of node.group?.nodeIdList ?? []) map.set(id, node.id);
	return map;
}

// the holding node of each node, a container or a group (one at most: holdCheck): Map nodeId -> id
export function diagramHoldMapGet(nodes) {
	const map = diagramGroupMapGet(nodes);
	for (const [id, containerId] of diagramContainerMapGet(nodes)) map.set(id, containerId);
	return map;
}

// the container whose body each node lies in (card-diagram-impl.md#holding-things): the one holding it,
// or holding the group it is in (a group has no space of its own: what it holds lies where it lies);
// none: the canvas. Map nodeId -> containerId
export function diagramSpaceMapGet(nodes) {
	const holdOf = diagramHoldMapGet(nodes);
	const isContainer = new Set((nodes ?? []).filter(node => node.contain).map(node => node.id));
	const map = new Map();
	for (const id of holdOf.keys()) {
		const seen = new Set([id]);
		for (let parentId = holdOf.get(id); parentId && !seen.has(parentId); parentId = holdOf.get(parentId)) {
			seen.add(parentId);
			if (isContainer.has(parentId)) { map.set(id, parentId); break; }
		}
	}
	return map;
}

// the container holding each node: Map nodeId -> containerId
export function diagramContainerMapGet(nodes) {
	const map = new Map();
	for (const node of nodes ?? []) for (const id of node.contain?.nodeIdList ?? []) map.set(id, node.id);
	return map;
}

function nodeDimensionsGet(node, measurements) {
	return { width: node.size.width === 'auto' ? measurements[node.id]?.width ?? node.sizeDefault.width : node.size.width, height: node.size.height === 'auto' ? measurements[node.id]?.height ?? node.sizeDefault.height : node.size.height };
}

// around: { nodeIdList, padding? } of a background drawn around other nodes. padding: a
// number for every side, or { top, right, bottom, left }, each 0 when absent
function aroundRead(input, id) {
	mapping(input, `${id}.around`);
	const nodeIdList = list(input.nodeIdList, `${id}.around.nodeIdList`).map((idOther) => text(idOther, `${id}.around.nodeIdList`));
	if (nodeIdList.length === 0) throw new Error(`${id}.around needs at least one node in nodeIdList.`);
	if (nodeIdList.includes(id)) throw new Error(`${id}.around cannot name the node itself.`);
	return { nodeIdList, padding: paddingRead(input.padding, `${id}.around.padding`) };
}

// where every node is, and the size of those drawn around others: a background with `around`
// is the union of the rects of its nodes as drawn (their measured sizes included), with its
// padding, so it follows them when a card grows. positions: Map id -> { x, y }; sizeById:
// Map id -> { width, height } of those backgrounds, and of the nodes a placer sizes
//
// A **placer** (layout.placerList, given by a feature of the registry: node-registry.js) places
// nodes by rules of its own, from their sizes as drawn, each time they are asked for:
//   { id, isPlaced(nodeId), place({ nodes, positions, sizeById, sizeOf(node), override }) -> anything }
// it writes into positions (and into sizeById a size it dictates, { width?, height? }); what it
// answers is kept as placedById.get(id), for whoever draws over the diagram. A node it places has
// no place in the automatic layout and its own `position` is not read. override: Map id -> { x, y },
// the place of a node while it is dragged, so what follows it follows it there
//
// A **container** (a node with `contain`, a kind laying out others: card-diagram-impl.md#a-container)
// places the nodes it holds inside its box after its title, one under another, side by side or in
// a grid (its layout's direction), each as wide as its cell (a node as wide as its words keeps its
// width), and takes its size by its size mode: following
// them (fit, wrap) or given (tall, box: what does not fit its body is clipped, and scrolled by
// option.scrollById: Map containerId -> px). A reader may see one whose height is given at its full
// height (option.heightFullIdSet: Set of containerId, the reader's, never saved): its height then
// follows what it holds, as if none were given. A node it holds has no place of its own, but in a
// container laid out freely (direction free), where its position is its place in the body, from the
// body's top left corner (no position: where the grid of its columns would put it); dragged, it
// follows the pointer (override). Answered as containById: Map containerId -> { x, y, width, height,
// isHeightGiven (as written), isHeightFull, direction, columnCount, innerWidth, contentHeight,
// bodyLeft, bodyTop, bodyHeight, scroll, scrollMax, slotList: [{ id, x, y, width, height }] } and
// clipById: Map nodeId -> { top, bottom, isHidden } for a node cut by the body of its container
// (containClipStyleOf: the style that cuts it)
export function diagramPlacesGet(nodes, layout, measurements = {}, override, { scrollById, heightFullIdSet } = {}) {
	const placerList = layout.placerList ?? [];
	// what lies in the body of a container (held by it, or by a group in it) is placed by it
	const spaceOf = diagramSpaceMapGet(nodes);
	const isPlaced = node => spaceOf.has(node.id) || placerList.some(placer => placer.isPlaced(node.id));
	// a box derived from others (a background around them, a group) is placed after them; a group with a
	// box of its own stands where it is written, outside the automatic layout
	const positions = diagramPositionsBaseGet(nodes.filter(node => !node.around && !node.group && !isPlaced(node)), layout, measurements);
	for (const node of nodes) if (node.group && !node.group.isFit && node.position !== 'auto' && !spaceOf.has(node.id)) positions.set(node.id, node.position);
	const sizeById = new Map();
	const placedById = new Map();
	for (const placer of placerList) placedById.set(placer.id, placer.place({ nodes, positions, sizeById, sizeOf: node => nodeDimensionsGet(node, measurements), override }));
	const byId = new Map(nodes.map(node => [node.id, node]));
	const { containById, clipById } = containPlace(nodes, byId, spaceOf, positions, sizeById, measurements, override, scrollById, heightFullIdSet);
	// a group with a box of its own in the body of a container: its place written in that body
	for (const node of nodes) {
		const placed = node.group && !node.group.isFit && node.position !== 'auto' ? containById.get(spaceOf.get(node.id)) : null;
		if (placed) positions.set(node.id, { x: placed.bodyLeft + node.position.x, y: placed.bodyTop + node.position.y - (placed.scroll ?? 0) });
	}
	// the boxes derived from others, each after what it is derived from (a group in a group, a
	// background around a group): a background around nodes, a group around what it holds, and the
	// place of a group with a box of its own and no place written (where what it holds begins)
	const derivedById = new Map();
	const rectOf = (idOther) => {
		const other = byId.get(idOther);
		if (!other) return null;
		if (other.around || other.group) return derivedPlace(other);
		const position = positions.get(idOther);
		return position ? { ...position, ...nodeSizePlacedOf(nodeDimensionsGet(other, measurements), sizeById.get(idOther)) } : null;
	};
	function derivedPlace(node) {
		if (derivedById.has(node.id)) return derivedById.get(node.id);
		derivedById.set(node.id, null);
		const isOwnBox = node.group && !node.group.isFit;
		const rectList = (node.around ?? node.group).nodeIdList.map(rectOf).filter(Boolean);
		let rect = null;
		if (isOwnBox) {
			const at = positions.get(node.id) ?? (rectList.length ? { x: Math.min(...rectList.map(item => item.x)), y: Math.min(...rectList.map(item => item.y)) } : { x: 0, y: 0 });
			positions.set(node.id, at);
			rect = { ...at, width: node.size.width, height: node.size.height };
		} else if (rectList.length) {
			const { top, right, bottom, left } = (node.around ?? node.group).padding;
			const x = Math.min(...rectList.map(item => item.x)) - left;
			const y = Math.min(...rectList.map(item => item.y)) - top;
			rect = { x, y, width: Math.max(...rectList.map(item => item.x + item.width)) + right - x, height: Math.max(...rectList.map(item => item.y + item.height)) + bottom - y };
			positions.set(node.id, { x, y });
			sizeById.set(node.id, { width: rect.width, height: rect.height });
		}
		derivedById.set(node.id, rect);
		return rect;
	}
	for (const node of nodes) if (node.around || node.group) derivedPlace(node);
	// a group in the body of a container is cut by that body as what it holds is, where it scrolls out
	for (const node of nodes) {
		if (!node.group || !spaceOf.has(node.id)) continue;
		const placed = containById.get(spaceOf.get(node.id));
		const rect = derivedById.get(node.id);
		if (!placed || !rect || placed.scrollMax + placed.scroll <= 0) continue;
		const top = Math.max(0, placed.bodyTop - rect.y);
		const bottom = Math.max(0, rect.y + rect.height - (placed.bodyTop + placed.bodyHeight));
		if (top > 0 || bottom > 0) clipById.set(node.id, { top, bottom, isHidden: top + bottom >= rect.height });
	}
	return { positions, sizeById, placedById, containById, clipById };
}

// the containers of a diagram, laid out (diagramPlacesGet): sizes bottom-up (a container in another
// is sized first), places top-down from the containers lying in no other's body (spaceOf)
function containPlace(nodes, byId, spaceOf, positions, sizeById, measurements, override, scrollById, heightFullIdSet) {
	const containById = new Map();
	const clipById = new Map();
	const containerList = nodes.filter(node => node.contain);
	if (!containerList.length) return { containById, clipById };
	// the width a node takes of itself in a container whose width follows: as written, else its
	// default (never what it was stretched to, so a container shrinks when its widest node does)
	const widthOwnOf = node => (node.contain ? sizeOf(node).width : typeof node.size.width === 'number' ? node.size.width : node.isWidthFit ? measurements[node.id]?.width ?? node.sizeDefault.width : node.sizeDefault.width);
	const heightOf = node => (node.size.height === 'auto' ? measurements[node.id]?.height ?? node.sizeDefault.height : node.size.height);
	const memo = new Map();
	// what lies in the body of a container laying out freely: what it holds, through its groups (a group
	// in it, and a group in that one, have no space of their own), never into a container it holds
	const bodyChildListOf = (container) => {
		const list = [];
		const visit = (id, seen) => {
			const node = byId.get(id);
			if (!node || seen.has(id)) return;
			seen.add(id);
			if (node.group) for (const idHeld of node.group.nodeIdList) visit(idHeld, seen);
			else list.push(node);
		};
		const seen = new Set([container.id]);
		for (const id of container.contain.nodeIdList) visit(id, seen);
		return list;
	};
	// the boxes of the groups in the body of a container laying out freely, from the slots of what they
	// hold (in the body's coordinates), a group in a group around the inner one's box
	const bodyGroupFrameListOf = (container, slotList) => {
		const slotById = new Map(slotList.map(slot => [slot.child.id, slot]));
		const frameById = new Map();
		const frameOf = (id) => {
			if (frameById.has(id)) return frameById.get(id);
			frameById.set(id, null);
			const node = byId.get(id);
			let frame = null;
			if (node?.group && !node.group.isFit && node.position !== 'auto') frame = { x: node.position.x, y: node.position.y, width: node.size.width, height: node.size.height };
			else if (node?.group?.isFit) {
				const rectList = node.group.nodeIdList.map(idHeld => (byId.get(idHeld)?.group ? frameOf(idHeld) : slotById.get(idHeld))).filter(Boolean);
				if (rectList.length) {
					const { top, right, bottom, left } = node.group.padding;
					const x = Math.min(...rectList.map(rect => rect.x)) - left;
					const y = Math.min(...rectList.map(rect => rect.y)) - top;
					frame = { x, y, width: Math.max(...rectList.map(rect => rect.x + rect.width)) + right - x, height: Math.max(...rectList.map(rect => rect.y + rect.height)) + bottom - y };
				}
			}
			frameById.set(id, frame);
			return frame;
		};
		const list = [];
		const visit = (id, seen) => {
			const node = byId.get(id);
			if (!node?.group || seen.has(id)) return;
			seen.add(id);
			const frame = frameOf(id);
			if (frame) list.push(frame);
			for (const idHeld of node.group.nodeIdList) visit(idHeld, seen);
		};
		const seen = new Set();
		for (const id of container.contain.nodeIdList) visit(id, seen);
		return list;
	};
	// its size and where each node it holds stands in its body ({ x, y } from the body's top left
	// corner, the size it is given): cells in rows of columnCount (a column: one, a row: all of them),
	// as wide as an equal share of a width given, else as the widest node (a row: each its own width)
	function sizeOf(container, widthGiven) {
		const key = `${container.id}|${widthGiven ?? ''}`;
		if (memo.has(key)) return memo.get(key);
		const { inset, gap, heightEmpty, direction, columnCount } = container.contain.layout;
		// laid out freely, it places all that lies in its body: what it holds, and what the groups it holds
		// hold (a group is drawn around them after: diagramPlacesGet); else what it holds, in order
		const childList = direction === CONTAIN_DIRECTION_FREE ? bodyChildListOf(container) : container.contain.nodeIdList.map(id => byId.get(id)).filter(Boolean);
		const widthWritten = widthGiven ?? (typeof container.size.width === 'number' ? container.size.width : null);
		const columns = direction === 'row' ? Math.max(1, childList.length) : columnCount;
		const isOwnWidth = direction === 'row' && widthWritten === null;
		const widthMinInner = container.sizeDefault.width - inset.left - inset.right;
		const cellWidth = widthWritten !== null ? Math.max(1, (widthWritten - inset.left - inset.right - gap * (columns - 1)) / columns)
			: Math.max(direction === 'column' ? widthMinInner : 1, ...childList.map(widthOwnOf));
		const isFree = direction === CONTAIN_DIRECTION_FREE;
		const slotList = [];
		let rowTop = 0;
		let x = 0;
		let rowHeight = 0;
		childList.forEach((child, index) => {
			const column = index % columns;
			if (column === 0 && index > 0) { rowTop += rowHeight + gap; rowHeight = 0; x = 0; }
			// laid out freely, a node keeps a width written to it; the others take the cell of the grid
			const width = child.isWidthFit || isOwnWidth || (isFree && typeof child.size.width === 'number') ? widthOwnOf(child) : cellWidth;
			const height = child.contain ? sizeOf(child, width).height : heightOf(child);
			slotList.push({ child, x: isOwnWidth ? x : column * (cellWidth + gap), y: rowTop, width, height });
			x += width + gap;
			rowHeight = Math.max(rowHeight, height);
		});
		let contentHeight = childList.length ? rowTop + rowHeight : heightEmpty;
		let contentWidth = isOwnWidth ? Math.max(widthMinInner, x - gap) : childList.length || widthWritten !== null ? cellWidth * columns + gap * (columns - 1) : widthMinInner;
		// laid out freely: a node whose place is written stands there in the body (from its top left
		// corner), kept inside its width; one with none stands where the grid would put it, so a
		// container turned free first shows what it holds as it was
		if (isFree) {
			const innerWritten = widthWritten !== null ? Math.max(1, widthWritten - inset.left - inset.right) : null;
			for (const slot of slotList) {
				const position = slot.child.position;
				if (!position || position === 'auto') continue;
				slot.x = Math.max(0, innerWritten !== null ? Math.min(position.x, innerWritten - slot.width) : position.x);
				slot.y = Math.max(0, position.y);
			}
			if (slotList.length) {
				// the groups in its body take room too: each drawn around what it holds, its padding round it
				const frameList = bodyGroupFrameListOf(container, slotList);
				contentHeight = Math.max(...slotList.map(slot => slot.y + slot.height), ...frameList.map(frame => frame.y + frame.height));
				if (widthWritten === null) contentWidth = Math.max(widthMinInner, ...slotList.map(slot => slot.x + slot.width), ...frameList.map(frame => frame.x + frame.width));
			}
		}
		const innerWidth = widthWritten !== null ? Math.max(1, widthWritten - inset.left - inset.right) : contentWidth;
		// a height given, unless its reader sees it at its full height
		const isHeightGiven = typeof container.size.height === 'number';
		const isHeightFull = isHeightGiven && Boolean(heightFullIdSet?.has(container.id));
		const height = isHeightGiven && !isHeightFull ? container.size.height : inset.top + contentHeight + inset.bottom;
		const size = { width: widthWritten ?? innerWidth + inset.left + inset.right, height, isHeightGiven, isHeightFull, innerWidth, contentHeight, slotList };
		memo.set(key, size);
		return size;
	}
	function place(container, widthGiven) {
		const origin = positions.get(container.id);
		if (!origin) return;
		const size = sizeOf(container, widthGiven);
		const { inset, direction, columnCount } = container.contain.layout;
		sizeById.set(container.id, { width: size.width, height: size.height });
		const bodyLeft = origin.x + inset.left;
		const bodyTop = origin.y + inset.top;
		const bodyHeight = Math.max(0, size.height - inset.top - inset.bottom);
		const scrollMax = Math.max(0, size.contentHeight - bodyHeight);
		const scroll = Math.min(scrollMax, Math.max(0, scrollById?.get(container.id) ?? 0));
		const slotList = [];
		for (const slot of size.slotList) {
			const { child } = slot;
			const x = bodyLeft + slot.x;
			const y = bodyTop + slot.y - scroll;
			slotList.push({ id: child.id, x, y, width: slot.width, height: slot.height });
			const held = override?.get(child.id);
			positions.set(child.id, held ? { x: held.x, y: held.y } : { x, y });
			sizeById.set(child.id, child.contain ? { width: slot.width, height: slot.height } : { width: slot.width });
			// cut by the body of its container where it scrolls out of it (not while it is dragged)
			if (!held && scrollMax + scroll > 0) {
				const top = Math.max(0, bodyTop - y);
				const bottom = Math.max(0, y + slot.height - (bodyTop + bodyHeight));
				if (top > 0 || bottom > 0) clipById.set(child.id, { top, bottom, isHidden: top + bottom >= slot.height });
			}
			if (child.contain) place(child, slot.width);
		}
		containById.set(container.id, { x: origin.x, y: origin.y, width: size.width, height: size.height, isHeightGiven: size.isHeightGiven, isHeightFull: size.isHeightFull, direction, columnCount, innerWidth: size.innerWidth, contentHeight: size.contentHeight, bodyLeft, bodyTop, bodyHeight, scroll, scrollMax, slotList });
	}
	for (const container of containerList) if (!spaceOf.has(container.id)) place(container);
	return { containById, clipById };
}

// the style cutting a node a container holds where it scrolls out of the container's body (clip:
// clipById of diagramPlacesGet), {} when nothing of it is cut: above and below only, its sides open
// (what stands out of them: its handles, its controls beside the container); wholly out, hidden
export function containClipStyleOf(clip) {
	if (!clip) return {};
	// a side not cut stays open, so what a node draws past its edge there (a name on its top edge) is kept
	const sideOf = value => (value > 0 ? `${Math.round(value)}px` : '-100vmax');
	return { clipPath: `inset(${sideOf(clip.top)} -100vmax ${sideOf(clip.bottom)} -100vmax)`, ...(clip.isHidden ? { visibility: 'hidden' } : {}) };
}

// where a node would go among what a container holds, at a point of the diagram (its drop): the
// index of the first of the others standing after the point, in the order they are read (rows top
// to bottom, then left to right). placed: the container as placed (containById); exceptId: the node
// dragged, not counted
export function containIndexAt(placed, point, exceptId = null) {
	const slotList = (placed?.slotList ?? []).filter(slot => slot.id !== exceptId);
	// laid out freely, the order says nothing of where a node stands: it goes after the others
	if (!point || placed?.direction === CONTAIN_DIRECTION_FREE) return slotList.length;
	const isBefore = slot => (placed.direction === 'column'
		? slot.y + slot.height / 2 < point.y
		: slot.y + slot.height < point.y || (point.y >= slot.y && slot.x + slot.width / 2 < point.x));
	return slotList.filter(isBefore).length;
}

// where a node let go in a container laid out freely stands in its body: its top left corner
// (position, in the coordinates of the diagram) from the body's, the body scrolled as it is, kept
// inside its width (width: the node's). placed: the container as placed (containById). null: no place
export function containFreePlaceOf(placed, position, width = 0) {
	if (!placed || !position) return null;
	const x = position.x - placed.bodyLeft;
	const y = position.y - placed.bodyTop + (placed.scroll ?? 0);
	return { x: Math.round(Math.max(0, Math.min(x, placed.innerWidth - width))), y: Math.round(Math.max(0, y)) };
}

function diagramPositionsBaseGet(nodes, layout, measurements) {
	const dimensions = node => nodeDimensionsGet(node, measurements);
	const automatic = nodes.filter(node => node.position === 'auto');
	const cell = { width: Math.max(1, ...automatic.map(node => dimensions(node).width)) + layout.gap.x, height: Math.max(1, ...automatic.map(node => dimensions(node).height)) + layout.gap.y };
	const occupied = nodes.filter(node => node.position !== 'auto').map(node => ({ ...node.position, ...dimensions(node) }));
	const positions = new Map(nodes.filter(node => node.position !== 'auto').map(node => [node.id, node.position]));
	let cursor = 0;
	for (const node of automatic) {
		let candidate;
		let attempts = 0;
		do {
			if (++attempts > 10000) throw new Error('Automatic grid is obstructed; change positions or grid settings.');
			candidate = { x: (cursor % layout.columns) * cell.width, y: Math.floor(cursor / layout.columns) * cell.height, ...dimensions(node) };
			cursor += 1;
		} while (occupied.some(rect => candidate.x < rect.x + rect.width + layout.gap.x && candidate.x + candidate.width + layout.gap.x > rect.x && candidate.y < rect.y + rect.height + layout.gap.y && candidate.y + candidate.height + layout.gap.y > rect.y));
		occupied.push(candidate);
		positions.set(node.id, { x: candidate.x, y: candidate.y });
	}
	return positions;
}

// one card outside a canvas (CardStandalone.jsx): `{ version: 1, node }`, the
// node of a kind of the registry that is a card (has a schema). data without
// `version` is the older form of the series, converted by the registry's
// cardLegacyConvert when it has one
export function cardStandaloneNormalize(input, registry) {
	mapping(input, 'card');
	const value = input.version === undefined && registry?.cardLegacyConvert ? registry.cardLegacyConvert(input) : input;
	if (value.version !== 1) throw new Error('A card needs version: 1 and node.');
	const node = diagramNormalize({ version: 1, nodes: [value.node] }, registry).nodes[0];
	if (!registry.kindByType[node.renderer.type]?.schema) throw new Error(`${node.id}: a ${node.renderer.type} node is not a card.`);
	return node;
}

// the id of the hidden point node that stands for a dangling endpoint on the
// canvas (DiagramERStore); never an authored node id
export function pointNodeIdBuild(connectionId, role) {
	return `~end:${role}:${connectionId}`;
}

export const lineTypeList = lineTypes;
export const markerTypeList = markerTypes;
export const attachPolicyList = attachPolicies;

// the part of a card a handle is drawn on. a handle on the node as a whole stands, on each side,
// where its kind says (contract.anchorBodyDrawn: a mark, on its shape, and under its words for a
// handle at the bottom: CardMarkData.js). a line to a card as a whole leaving its bottom leaves
// its footer, the strip under its rows, at its offset, so it is never read as leaving the last row
// (every card has one). a line to a card as a whole, at the middle of its left or right side, ends
// where the kind says (contract.anchorSideDrawn): a table card, the middle of its title line. only
// the drawing changes: the handle stays what it was written as
export function handleAnchorDrawnOf(node, handle) {
	const { target, side, offset } = handle.anchor;
	if (target === 'body' && node.anchorBodyDrawn?.[side]) return node.anchorBodyDrawn[side];
	if (target === 'body' && side === 'bottom' && node.anchorBottomDrawn) return node.anchorBottomDrawn;
	const isCardSide = target === 'body' && (side === 'left' || side === 'right') && offset === 0.5;
	return isCardSide && node.anchorSideDrawn ? node.anchorSideDrawn : target;
}

// how high the caps of a cylinder are, a part of the height of its outline (a mark: CardMark.jsx)
export const ANCHOR_CYLINDER_CAP = 0.24;

// the point of a handle on an anchor: on its side at its offset, moved onto the outline of the
// anchor when it is not a rectangle (an element says so, data-anchor-outline: ellipse, cylinder; a
// kind, to an arranger, contract.anchorOutlineOf), so a line ends on a circle where it touches it.
// rect { left, top, width, height } in any unit; answers { x, y } in the same
export function anchorPointOnOutline(rect, side, offset, outline = 'rect') {
	const { left, top, width, height } = rect;
	const isHorizontal = side === 'top' || side === 'bottom';
	const point = {
		x: isHorizontal ? left + width * offset : side === 'left' ? left : left + width,
		y: isHorizontal ? (side === 'top' ? top : top + height) : top + height * offset,
	};
	if (outline !== 'ellipse' && outline !== 'cylinder') return point;
	const radiusX = width / 2;
	const centerX = left + radiusX;
	if (outline === 'cylinder') {
		if (!isHorizontal) return point;
		const radiusY = (height * ANCHOR_CYLINDER_CAP) / 2;
		const depth = radiusY * (1 - Math.sqrt(Math.max(0, 1 - ((point.x - centerX) / radiusX) ** 2)));
		return { x: point.x, y: side === 'top' ? top + depth : top + height - depth };
	}
	const radiusY = height / 2;
	const centerY = top + radiusY;
	if (isHorizontal) {
		const part = Math.sqrt(Math.max(0, 1 - ((point.x - centerX) / radiusX) ** 2));
		return { x: point.x, y: side === 'top' ? centerY - radiusY * part : centerY + radiusY * part };
	}
	const part = Math.sqrt(Math.max(0, 1 - ((point.y - centerY) / radiusY) ** 2));
	return { x: side === 'left' ? centerX - radiusX * part : centerX + radiusX * part, y: point.y };
}
