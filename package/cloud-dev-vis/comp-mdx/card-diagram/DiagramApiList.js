import { apiDefine } from '../../../../main/frontend/src/lib/doc-api.js';
import { compDefinitionNormalize, compIdResolve } from '../../../../main/comp-doc/registry/comp-registry.js';
import { blockDataGet, blockLocate, docModelEnsure } from '../../../../main/comp-doc/api/api-doc.js';
import { DiagramEditStore } from './DiagramEditStore.js';
import { diagramCanvasFind, diagramCanvasListGet } from './DiagramCanvasRegistry.js';
import { lineTypeList } from './DiagramERData.js';
import { ROUTE_DIRECTION_LIST, routeOverlapListGet, routePathPolylineGet, routeResolve, routeTypeHasAnchors, routeTypeIsBezier } from './DiagramRoute.js';
import { DEPTH_MOVE_LIST, depthTargetOfKey } from './DiagramDepth.js';
import { HANDLE_DIRECTION_LIST, HANDLE_SIDE_LIST } from './DiagramNodeHandle.js';

// The apis a diagram component exposes (doc_page_impl_api.md#the-apis-of-a-component,
// card-diagram-connection-line.md#the-apis): what the edit card does to a connection line,
// for an agent or a script. Every write goes through a command of DiagramEditStore, so its
// validation is the one the editor has.
//
// While an edit session is open on the block, the command works on its draft: it is
// undoable there, and written when the author saves (the answer says isDraft). Otherwise
// the data of the block is read, changed by the same command, and written as a save would
// (doc/blockDataSet). A place on the canvas (x, y) needs the diagram drawn on the page, as
// where the ends of the line are is known only there; along with offsetX, offsetY needs nothing.

const blockParam = { name: 'block', type: 'any', description: 'the diagram: the index of its block, or the id of its component (id=...); the first such diagram of the document when absent' };
const docParam = { name: 'doc', type: 'string', description: 'the document, as a link target; the current one when absent' };
const connectionParam = { name: 'connectionId', type: 'string', isRequired: true, description: 'the id of the connection' };
const anchorParam = { name: 'anchorId', type: 'string', isRequired: true, description: 'the id of the anchor (connectionRouteGet lists them)' };
const placeParamList = [
	{ name: 'x', type: 'number', description: 'the place, in diagram coordinates (the diagram must be drawn on the page)' },
	{ name: 'y', type: 'number', description: 'the place, in diagram coordinates' },
	{ name: 'along', type: 'number', description: 'which end it follows: 0 the source, 1 the target, between a share of each' },
	{ name: 'offsetX', type: 'number', description: 'its offset from the point at "along" on the line between the ends' },
	{ name: 'offsetY', type: 'number', description: 'its offset from the point at "along" on the line between the ends' },
];
const viewParam = { name: 'viewId', type: 'string', description: 'the view it is about; the default one when absent' };
const nodeParam = { name: 'nodeId', type: 'string', isRequired: true, description: 'the id of the node' };
const nodeHandleParam = { name: 'handleId', type: 'string', isRequired: true, description: 'the id of the node handle (nodeHandleListGet lists them)' };
const nodeHandlePlaceParamList = [
	{ name: 'target', type: 'string', description: 'the part of the node it stands on: body (the node as a whole), header, footer, or a row (row/<id>, column/<id> …; nodeHandleListGet lists the parts)' },
	{ name: 'side', type: 'string', valueList: HANDLE_SIDE_LIST, description: 'the side of that part; one the part offers' },
	{ name: 'offset', type: 'number', description: 'where along the side, 0 to 1: the top or left end is 0' },
];
const handleValueParam = { name: 'value', type: 'any', description: `right-angled: ${ROUTE_DIRECTION_LIST.join(', ')} or null for auto; curve: { x, y } or null for none` };

// the diagram block an api works on, and how to read and change it
async function diagramLocate(context, { block, doc }, registry) {
	const ensured = await docModelEnsure(context, doc);
	if (ensured.message) return { message: ensured.message };
	const { configDoc } = context.stores.sourceStore;
	const { compId } = context.comp;
	const isDiagram = (item) => Boolean(item.component) && compIdResolve(configDoc, item.component.compName) === compId;
	let located;
	if (block === undefined || block === null || block === '') {
		const index = ensured.model.blockList.findIndex(isDiagram);
		if (index === -1) return { message: `${ensured.path} has no ${compId} diagram` };
		located = { block: ensured.model.blockList[index], index };
	} else {
		located = blockLocate(ensured.model, block);
		if (located.message) return { message: located.message };
		if (!isDiagram(located.block)) return { message: `block ${located.index} is not a ${compId} diagram` };
	}
	const data = await blockDataGet(context, located.block);
	if (data.message) return { message: data.message };
	const canvas = diagramCanvasFind(ensured.path, data.raw);
	const editor = canvas?.editorGet();
	const resolve = (name, placement) => {
		const definition = compDefinitionNormalize(context.stores.docStore.compById[compIdResolve(configDoc, name)]);
		return definition?.placementList?.includes(placement) ? definition.expose?.[placement] : undefined;
	};
	let store;
	try {
		store = editor?.store ?? new DiagramEditStore(data.raw ?? '', 'diagram', resolve, registry);
	} catch (error) {
		return { message: `the diagram does not read: ${error.message}` };
	}
	return { path: ensured.path, index: located.index, canvas, editor, store };
}

// one command on the diagram: the draft of the open session, or the data of the block
async function diagramChange(context, params, registry, command) {
	const diagram = await diagramLocate(context, params, registry);
	if (diagram.message) return { code: -1, message: diagram.message };
	const { store, editor } = diagram;
	// a canvas whose data was just written has not been drawn anew yet: until then it is
	// the only canvas of the document drawing a line of this id
	const endsGet = (connectionId) => {
		const connection = store.connectionGet(connectionId);
		const canvasList = diagram.canvas ? [diagram.canvas] : diagramCanvasListGet().filter((canvas) => canvas.sourcePath === diagram.path && canvas.endsGet(connectionId, connection));
		return canvasList.length === 1 ? canvasList[0].endsGet(connectionId, connection) : null;
	};
	let result;
	const run = () => { result = command(store, endsGet, diagram); };
	if (editor) editor.change(run);
	else run();
	if (result === false || result === null) return { code: -1, message: store.message || 'the change was not applied' };
	if (editor) return { code: 0, data: { result, isDraft: true }, message: 'changed in the draft of the open session: saved when the author saves' };
	const written = await context.call('doc/blockDataSet', { raw: store.rawDraft, block: diagram.index, doc: diagram.path });
	return written.code === 0 ? { code: 0, data: { result, isDraft: false }, message: '' } : written;
}

// where to put an anchor: a place of the canvas (x, y), or as the data keeps it
function placeInputGet({ x, y, along, offsetX, offsetY }, ends) {
	const isPoint = x !== undefined || y !== undefined;
	if (!isPoint) {
		return { input: { ...(along !== undefined ? { along } : {}), ...(offsetX !== undefined ? { x: offsetX } : {}), ...(offsetY !== undefined ? { y: offsetY } : {}) } };
	}
	if (x === undefined || y === undefined) return { message: 'a place on the canvas needs both x and y' };
	if (!ends) return { message: 'x and y need the diagram drawn on the page, to know where the ends of the line are: open the document, or give along, offsetX and offsetY' };
	return { input: { point: { x, y }, ends, ...(along !== undefined ? { along } : {}) } };
}

// where the nodes and the lines of a diagram are drawn on its canvas, for a step in depth
// (DiagramEditStore.depthMove: keys of DiagramDepth.js); undefined when it is not drawn on the page
function depthGeometryOf(canvas) {
	const geometry = canvas?.geometryGet?.();
	if (!geometry) return undefined;
	const dById = new Map((canvas.lineListGet?.() ?? []).map(line => [line.id, line.d]));
	return {
		rectOf: (key) => {
			const target = depthTargetOfKey(key);
			if (target.nodeId !== undefined) return geometry.rectOf(target.nodeId);
			const pointList = dById.has(target.connectionId) ? routePathPolylineGet(dById.get(target.connectionId)) : [];
			if (!pointList.length) return null;
			const xList = pointList.map(point => point.x);
			const yList = pointList.map(point => point.y);
			return { x: Math.min(...xList), y: Math.min(...yList), width: Math.max(...xList) - Math.min(...xList), height: Math.max(...yList) - Math.min(...yList) };
		},
	};
}

// lines of a canvas on top of each other (card-diagram-usage.md#no-lines-on-top-of-each-other)
export function diagramOverlapListGet() {
	return diagramCanvasListGet().map((canvas) => ({ sourcePath: canvas.sourcePath, title: canvas.title, overlapList: routeOverlapListGet(canvas.lineListGet()) }));
}

export function diagramApiListBuild(registry) {
	const changeApi = (options, command) => apiDefine({
		palette: false,
		...options,
		paramList: [...options.paramList, blockParam, docParam],
		isAvailable: ({ stores }) => stores.editStore.isAvailable || stores.envStore.reasonGet('edit'),
		run: (context, params) => diagramChange(context, params, registry, (store, endsGet, diagram) => command(store, params, endsGet, diagram)),
	});
	// an api reading the diagram: the draft of an open session, or the data of the block
	const readApi = (options, read) => apiDefine({
		palette: false,
		...options,
		paramList: [...options.paramList, blockParam, docParam],
		run: async (context, params) => {
			const diagram = await diagramLocate(context, params, registry);
			if (diagram.message) return { code: -1, message: diagram.message };
			return { blockIndex: diagram.index, ...read(diagram.store, params, diagram) };
		},
	});
	// the apis of the features of the registry (node-registry.js: feature.apiListBuild), built on the
	// same two: what a feature changes goes through the commands of its session, as in the editor
	const featureApiList = (registry?.featureList ?? []).flatMap(feature => feature.apiListBuild?.({ changeApi, readApi }) ?? []);
	return [
		...featureApiList,
		apiDefine({
			name: 'connectionRouteGet',
			label: 'Read the route of a connection line',
			description: 'Its line type, its route as the data keeps it, and, when the diagram is drawn on the page, where its anchors are and which way their handles point.',
			palette: false,
			paramList: [connectionParam, blockParam, docParam],
			run: async (context, params) => {
				const diagram = await diagramLocate(context, params, registry);
				if (diagram.message) return { code: -1, message: diagram.message };
				const connection = diagram.store.connectionGet(params.connectionId);
				if (!connection) return { code: -1, message: `no connection has the id "${params.connectionId}"` };
				const lineType = diagram.store.connectionLineTypeGet(connection);
				const hasAnchors = routeTypeHasAnchors(lineType);
				const route = hasAnchors ? diagram.store.connectionRouteGet(connection.id) : null;
				const ends = diagram.canvas?.endsGet(connection.id, connection);
				const resolved = hasAnchors && ends ? routeResolve(lineType, route, ends) : null;
				return {
					blockIndex: diagram.index, lineType, hasAnchors, route, isDrawn: Boolean(ends),
					ends: ends ? { source: { x: ends.sourceX, y: ends.sourceY, side: ends.sourcePosition }, target: { x: ends.targetX, y: ends.targetY, side: ends.targetPosition } } : undefined,
					anchorList: resolved?.anchorList,
					pointList: resolved && !routeTypeIsBezier(lineType) ? resolved.pointList : undefined,
				};
			},
		}),
		apiDefine({
			name: 'connectionOverlapListGet',
			label: 'Find connection lines on top of each other',
			description: 'The check of a drawn diagram: for every canvas on the page now, the pairs of right-angled lines sharing a stretch beyond the final segment into an endpoint they have in common, or, between the same two endpoints, with nothing of their own.',
			palette: false,
			run: () => diagramOverlapListGet(),
		}),
		apiDefine({
			name: 'diagramArrangerListGet',
			label: 'List the arrangers of a diagram',
			description: 'What can arrange diagrams of this component, and, for the diagram named, whether it applies (card-diagram-arrange.md).',
			palette: false,
			paramList: [blockParam, docParam],
			run: async (context, params) => {
				const diagram = await diagramLocate(context, params, registry);
				if (diagram.message) return { code: -1, message: diagram.message };
				return { arrangerList: registry.arrangerList.map(({ id, label, description, isApplicable }) => ({ id, label, description, isApplicable: isApplicable?.(diagram.store.value) ?? true })) };
			},
		}),
		changeApi({
			name: 'diagramArrangerApply',
			label: 'Arrange a diagram by an arranger',
			description: 'Replaces the anchors of its lines, and, if the arranger places cards, moves its cards. Uses where things are drawn when the diagram is on the page, an estimate otherwise. Answers what the arranger reports.',
			paramList: [
				{ name: 'arrangerId', type: 'string', isRequired: true, description: 'the id of the arranger (diagramArrangerListGet lists them)' },
				{ name: 'connectionIdList', type: 'list', description: 'only these lines; the others stay as they are and are kept clear of' },
			],
		}, (store, { arrangerId, connectionIdList }, _endsGet, diagram) => {
			const arranger = registry.arrangerList.find((item) => item.id === arrangerId);
			if (!arranger) { store.message = `no arranger has the id "${arrangerId}"`; return false; }
			const reportList = store.arrangeApply(arranger, { geometry: diagram.canvas?.geometryGet?.(), ...(connectionIdList ? { connectionIdList } : {}) });
			return reportList ? { arrangerId, reportList } : false;
		}),
		changeApi({
			name: 'nodeRowDisplaySet',
			label: 'Choose the rows a table card shows',
			description: 'The list of what is drawn from top to bottom: row ids, "..." for a row break, { break: text } for one saying what was cut, { break: text, rowList: [ids], isExpanded } for one a reader can open to see the rows behind it. null shows all the rows.',
			paramList: [{ name: 'nodeId', type: 'string', isRequired: true, description: 'the id of the card' }, { name: 'rowDisplay', type: 'any', description: 'the list, or null' }, viewParam],
		}, (store, { nodeId, rowDisplay, viewId }) => {
			if (!store.nodeGet(nodeId)) return false;
			if (viewId) store.cardViewSet(nodeId, viewId);
			return store.rowDisplaySet(nodeId, rowDisplay ?? null);
		}),
		changeApi({
			name: 'nodeViewListSet',
			label: 'Set the views of a table card',
			description: 'A card has one or more views, each of a mode (plain, column, row) with the parameters of that mode. An empty list leaves the card its plain view.',
			paramList: [
				{ name: 'nodeId', type: 'string', isRequired: true, description: 'the id of the card' },
				{ name: 'viewList', type: 'list', description: 'the views: [{ id, label, mode, rowDisplay?, valueRowId?, fieldDisplay? }]; unchanged when absent' },
				{ name: 'viewDefault', type: 'any', description: 'the id of the default view; null for the first' },
				{ name: 'isViewSwitcherShown', type: 'boolean', description: 'whether the menu of views stands on the title line' },
			],
		}, (store, { nodeId, viewList, viewDefault, isViewSwitcherShown }) => {
			if (!store.nodeGet(nodeId)) return false;
			if (viewList !== undefined && !store.viewListWrite(nodeId, viewList)) return false;
			if (viewDefault !== undefined && !store.viewDefaultSet(nodeId, viewDefault)) return false;
			if (isViewSwitcherShown !== undefined && !store.viewSwitcherShownSet(nodeId, isViewSwitcherShown)) return false;
			return { viewList: store.nodeGet(nodeId).data.viewList ?? [] };
		}),
		changeApi({
			name: 'nodeRowBreakFoldSet',
			label: 'Put rows behind a row break of a table card',
			description: 'A reader can open the row break to see them. They leave the places they had in the list. An empty list leaves only the mark.',
			paramList: [
				{ name: 'nodeId', type: 'string', isRequired: true, description: 'the id of the card' },
				{ name: 'index', type: 'number', isRequired: true, description: 'the place of the row break in the list' },
				{ name: 'rowList', type: 'any', description: 'the ids of the rows; what it holds when absent' },
				{ name: 'isExpanded', type: 'boolean', description: 'open at first; what it says when absent' },
				viewParam,
			],
		}, (store, { nodeId, index, rowList, isExpanded, viewId }) => {
			if (!store.nodeGet(nodeId)) return false;
			if (viewId) store.cardViewSet(nodeId, viewId);
			return store.rowBreakFoldSet(nodeId, index, { rowList, isExpanded });
		}),
		changeApi({
			name: 'nodeRowBreakInsert',
			label: 'Insert a row break into a table card',
			description: 'A card showing all its rows starts a list of its own. Answers its place in the list.',
			paramList: [
				{ name: 'nodeId', type: 'string', isRequired: true, description: 'the id of the card' },
				{ name: 'afterRowId', type: 'string', description: 'after this row; at the end when absent' },
				{ name: 'text', type: 'string', description: 'what was cut; only the mark when absent' },
				viewParam,
			],
		}, (store, { nodeId, afterRowId, text, viewId }) => {
			if (!store.nodeGet(nodeId)) return false;
			if (viewId) store.cardViewSet(nodeId, viewId);
			return store.rowBreakInsert(nodeId, { afterRowId, text });
		}),
		readApi({
			name: 'diagramDepthListGet',
			label: 'Read what is drawn over what in a diagram',
			description: 'The nodes and the lines in drawing order, from the bottom to the top, each with its depth (0 when it writes none). At one depth a background (a color block) is under the lines, the lines under the nodes, and what is written later over what is written earlier.',
			paramList: [],
		}, store => ({ orderList: store.depthOrderList.map(item => ({ kind: item.kind, id: item.id, depth: item.depth })) })),
		changeApi({
			name: 'diagramDepthSet',
			label: 'Put a node or a line over or under the others',
			description: 'Its depth as a number (a higher one is drawn over a lower one; 0 takes the key away), or a move in the drawing order: front (over everything), back (under everything), forward (just over the nearest thing lying on it), backward (just under the nearest under it). A move writes the depths that give exactly that order, as few as possible, and is refused when there is nothing to pass. forward and backward pass the nearest thing that overlaps it when the diagram is drawn on the page, else the next thing in the order.',
			paramList: [
				{ name: 'nodeId', type: 'string', description: 'the node' },
				{ name: 'connectionId', type: 'string', description: 'the line, in the place of a node' },
				{ name: 'depth', type: 'number', description: 'its depth' },
				{ name: 'move', type: 'string', valueList: DEPTH_MOVE_LIST, description: 'a move in the drawing order, in the place of a depth' },
			],
		}, (store, { nodeId, connectionId, depth, move }, endsGet, diagram) => {
			if ((nodeId === undefined) === (connectionId === undefined)) { store.message = 'Say nodeId or connectionId, one of them.'; return false; }
			const target = nodeId === undefined ? { connectionId } : { nodeId };
			if (move !== undefined) return store.depthMove(target, move, { geometry: depthGeometryOf(diagram.canvas) });
			if (depth === undefined) { store.message = 'Say its depth, or a move.'; return false; }
			return store.depthSet(target, depth);
		}),
		// ---- the node handles of a node (card-diagram-impl.md#the-handles-of-a-node) ----
		readApi({
			name: 'nodeHandleListGet',
			label: 'Read the handles of a node, where lines attach',
			description: 'Each handle with the part of the node it stands on, its side and place along it, which way lines go through it, how many it takes and the lines on it; and the parts the node offers, each with its sides.',
			paramList: [nodeParam],
		}, (store, { nodeId }) => (store.nodeGet(nodeId)
			? {
				handleList: store.nodeHandleListGet(nodeId).map(handle => ({ id: handle.id, direction: handle.direction, anchor: handle.anchor, attachPolicy: handle.attachPolicy, isMarkerHidden: handle.isMarkerHidden === true, lineList: store.handleConnectionListGet(nodeId, handle.id).map(item => ({ connectionId: item.connection.id, role: item.role })) })),
				partList: store.nodeAnchorListGet(nodeId).map(anchor => ({ id: anchor.id, sideList: anchor.sideList })),
			}
			: { code: -1, message: `no node "${nodeId}"` })),
		changeApi({
			name: 'nodeHandleAdd',
			label: 'Add a handle to a node',
			description: 'On a part of the node (its body when absent), on a side (the freest when absent), at a place along it (the middle of the widest gap when absent). Answers its id, made of the part and the side.',
			paramList: [nodeParam, ...nodeHandlePlaceParamList, { name: 'direction', type: 'string', valueList: HANDLE_DIRECTION_LIST, description: 'in: lines arrive, out: they leave, both (the default)' }],
		}, (store, { nodeId, target, side, offset, direction }) => store.handleAdd(nodeId, { target: target ?? 'body', side: side ?? null, offset: offset ?? null, direction: direction ?? 'both' })),
		changeApi({
			name: 'nodeHandleSet',
			label: 'Change a handle of a node',
			description: 'Its place (part, side, offset: its lines follow), which way lines go through it, how many it takes, whether its square is drawn when read. Only what is given changes; a direction a line on it does not allow is refused.',
			paramList: [nodeParam, nodeHandleParam, ...nodeHandlePlaceParamList, { name: 'direction', type: 'string', valueList: HANDLE_DIRECTION_LIST, description: 'in, out or both' }, { name: 'attachPolicy', type: 'string', valueList: ['multiple', 'single'], description: 'many lines, or one' }, { name: 'isMarkerHidden', type: 'boolean', description: 'its square not drawn when read' }],
		}, (store, { nodeId, handleId, target, side, offset, direction, attachPolicy, isMarkerHidden }) => {
			if ([target, side, offset].some(value => value !== undefined) && !store.handleAnchorSet(nodeId, handleId, { target, side, offset })) return false;
			if (direction !== undefined && !store.handleDirectionSet(nodeId, handleId, direction)) return false;
			if (attachPolicy !== undefined && !store.handleAttachPolicySet(nodeId, handleId, attachPolicy)) return false;
			if (isMarkerHidden !== undefined && !store.handleMarkerHiddenSet(nodeId, handleId, isMarkerHidden)) return false;
			return true;
		}),
		changeApi({
			name: 'nodeHandleRemove',
			label: 'Remove a handle of a node',
			description: 'Each line on it moves to another handle of the same part that takes it, else keeps a free end where the handle was. Answers where each line went.',
			paramList: [nodeParam, nodeHandleParam],
		}, (store, { nodeId, handleId }) => {
			const plan = store.handleRemovePlanGet(nodeId, handleId).map(item => ({ connectionId: item.connection.id, role: item.role, handleIdTo: item.handleIdTo }));
			return store.handleRemove(nodeId, handleId) ? { lineList: plan } : false;
		}),
		changeApi({ name: 'connectionLabelSet', label: 'Set or remove the label of a connection line', description: 'A line has a label or has none, and a label may have no words: text "" keeps an empty label, null takes the label away. Its words are a cell text (an icon: {{icon:NAME}}).', paramList: [connectionParam, { name: 'text', type: 'any', isRequired: true, description: 'the words of its label ("" for an empty label), or null for none' }] },
			(store, { connectionId, text }) => (text === null ? store.connectionLabelRemove(connectionId) : store.connectionSet(connectionId, 'label', String(text)))),
		changeApi({ name: 'connectionLabelPositionSet', label: 'Set or free where the label of a connection line stands', description: 'Its position ratio: a part of the line\'s length, 0 at its start, 1 at its end. Set, no arranger moves it; null frees it (it stands where it is until an arranger places it).', paramList: [connectionParam, { name: 'position', type: 'any', isRequired: true, description: 'a number from 0 to 1, or null to free it' }] },
			(store, { connectionId, position }) => (position === null ? store.connectionLabelPositionFree(connectionId) : store.connectionLabelPositionSet(connectionId, position))),
		changeApi({ name: 'connectionLabelOrientationSet', label: 'Turn the words of the label of a connection line', description: 'horizontal: its words level (the default, written as nothing); along: turned to run along the line where the label stands, down a vertical stretch, so it reads as the line\'s and not its neighbor\'s, when its words fit on the straight stretch there (else level); alongForce: along wherever it stands.', paramList: [connectionParam, { name: 'orientation', type: 'string', isRequired: true, valueList: ['horizontal', 'along', 'alongForce'], description: 'horizontal, along or alongForce' }] },
			(store, { connectionId, orientation }) => store.connectionLabelOrientationSet(connectionId, orientation)),
		changeApi({ name: 'connectionLineTypeSet', label: 'Set the line type of a connection', description: 'A route is kept between the right-angled types and dropped on any other change.', paramList: [connectionParam, { name: 'lineType', type: 'string', isRequired: true, valueList: lineTypeList, description: 'the line type' }] },
			(store, { connectionId, lineType }) => store.connectionSet(connectionId, 'lineType', lineType)),
		changeApi({ name: 'connectionAnchorAdd', label: 'Add an anchor to a connection line', description: 'On the line nearest to a place (x, y; a curve keeps its shape), or at a place as the data keeps it (along, offsetX, offsetY). Answers the id of the anchor.', paramList: [connectionParam, ...placeParamList, { name: 'index', type: 'number', description: 'its place among the anchors, with along: the end of the list when absent' }, { name: 'handleIn', type: 'any', description: handleValueParam.description }, { name: 'handleOut', type: 'any', description: handleValueParam.description }, { name: 'isCoupled', type: 'boolean', description: 'a curve: its handles on one straight line (default true)' }] },
			(store, params, endsGet) => {
				const { connectionId, index, handleIn, handleOut, isCoupled } = params;
				const place = placeInputGet(params, endsGet(connectionId));
				if (place.message) { store.message = place.message; return false; }
				return store.connectionAnchorAdd(connectionId, place.input.point ? place.input : { ...place.input, ...(index !== undefined ? { index } : {}), ...(handleIn != null ? { handleIn } : {}), ...(handleOut != null ? { handleOut } : {}), ...(isCoupled !== undefined ? { isCoupled } : {}) });
			}),
		changeApi({ name: 'connectionAnchorMove', label: 'Move an anchor of a connection line', description: 'To a place (x, y), or as the data keeps it (along, offsetX, offsetY).', paramList: [connectionParam, anchorParam, ...placeParamList] },
			(store, params, endsGet) => {
				const place = placeInputGet(params, endsGet(params.connectionId));
				if (place.message) { store.message = place.message; return false; }
				return store.connectionAnchorMove(params.connectionId, params.anchorId, place.input);
			}),
		changeApi({ name: 'connectionAnchorRemove', label: 'Remove an anchor of a connection line', description: 'Its neighbours keep their handles.', paramList: [connectionParam, anchorParam] },
			(store, { connectionId, anchorId }) => store.connectionAnchorRemove(connectionId, anchorId)),
		changeApi({ name: 'connectionAnchorHandleSet', label: 'Set a handle of an anchor', description: 'On a curve a coupled handle takes the other along, unless isDecouple.', paramList: [connectionParam, anchorParam, { name: 'side', type: 'string', isRequired: true, valueList: ['in', 'out'], description: 'which handle' }, handleValueParam, { name: 'isDecouple', type: 'boolean', description: 'a curve: this handle moves alone from now on' }] },
			(store, { connectionId, anchorId, side, value, isDecouple }) => store.connectionAnchorHandleSet(connectionId, anchorId, side, value ?? null, { isDecouple: isDecouple === true })),
		changeApi({ name: 'connectionAnchorCoupleSet', label: 'Couple or decouple the handles of an anchor', description: 'A curve only. Coupling turns the in handle onto the straight line of the out handle, keeping its length.', paramList: [connectionParam, anchorParam, { name: 'isCoupled', type: 'boolean', isRequired: true, description: 'on one straight line, or free of each other' }] },
			(store, { connectionId, anchorId, isCoupled }) => store.connectionAnchorCoupleSet(connectionId, anchorId, isCoupled)),
		changeApi({ name: 'connectionEndHandleSet', label: 'Set the handle of an end of a connection line', description: 'null: none, the line leaves or arrives perpendicular to the border of the card.', paramList: [connectionParam, { name: 'role', type: 'string', isRequired: true, valueList: ['source', 'target'], description: 'which end' }, handleValueParam] },
			(store, { connectionId, role, value }) => store.connectionEndHandleSet(connectionId, role, value ?? null)),
		changeApi({ name: 'connectionRouteSet', label: 'Set the whole route of a connection line', description: 'As the data keeps it, or null: back to what the line type draws by itself.', paramList: [connectionParam, { name: 'route', type: 'any', description: '{ anchorList, source, target }, or null' }] },
			(store, { connectionId, route }) => store.connectionRouteSet(connectionId, route ?? null)),
	];
}
