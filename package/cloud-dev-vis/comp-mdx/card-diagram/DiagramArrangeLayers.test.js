import test from 'node:test';
import assert from 'node:assert/strict';
import { diagramArrangeApply, diagramArrangeRun } from './DiagramArrange.js';
import { labelLengthOf, routeOverlapListGet, routePathPolylineGet, routePolylineLengthGet, routePolylinePointAt, routeResolve } from './DiagramRoute.js';
import { anchorPointOnOutline, diagramNormalize, endpointKeyOf, handleAnchorDrawnOf } from './DiagramERData.js';
import { cardDiagramNodeKindList, cardDiagramNodeRegistry } from './card-diagram-node-registry.js';
import { nodeRegistryBuild } from './node-registry.js';
import { anchorPointEstimate, diagramGeometryEstimateBuild } from './DiagramArrangeOutline.js';
import { labelBandWidthOf, labelPositionListPlace } from './DiagramLabelPlace.js';
import { diagramArrangerLanesAcross, diagramArrangerLanesDown, diagramArrangerLayers, routeTurn } from './DiagramArrangeLayers.js';
import { cardMarkContractBuild, cardMarkRectOf } from './CardMarkData.js';

const registry = cardDiagramNodeRegistry;
const WIDTH = 160;
const HEIGHT = 60;
// a card of a fixed size, handles on its body: [id, direction, side]
const cardOf = (id, handleList, extra = {}) => ({ id, renderer: { type: 'card-brief' }, position: { x: 0, y: 0 }, size: { width: WIDTH, height: HEIGHT }, data: { title: id, icon: 'database' }, handles: handleList.map(([handleId, direction, side]) => ({ id: handleId, direction, anchor: { side } })), ...extra });
const lineOf = (id, source, target, extra = {}) => ({ id, source: { nodeId: source[0], handleId: source[1] }, target: { nodeId: target[0], handleId: target[1] }, ...extra });
// a kind drawn as a round mark, as a series builds one (CardMark.jsx: cardMarkKindBuild), beside the base kinds
const markRegistry = nodeRegistryBuild({ id: 'mark-test', label: 'Mark test', kindList: [...cardDiagramNodeKindList, { type: 'mark', label: 'Mark', contract: cardMarkContractBuild({ shape: 'circle' }), schema: null }] });

// a page, an api, a function, and below it a table, a bucket and a role; the page also reads the
// bucket by itself, past the api and the function. The handles start on the sides the author left
function systemBuild(extra = {}) {
	const nodes = [
		cardOf('page', [['out', 'out', 'right'], ['bytes', 'out', 'right']]),
		cardOf('api', [['in', 'in', 'left'], ['out', 'out', 'right']]),
		cardOf('function', [['in', 'in', 'left'], ['out', 'out', 'right']]),
		cardOf('table', [['in', 'in', 'left']]),
		cardOf('bucket', [['in', 'in', 'left']]),
		cardOf('role', [['in', 'in', 'left']]),
	];
	const connections = [
		lineOf('request', ['page', 'out'], ['api', 'in']), lineOf('call', ['api', 'out'], ['function', 'in']),
		lineOf('rows', ['function', 'out'], ['table', 'in']), lineOf('objects', ['function', 'out'], ['bucket', 'in']), lineOf('runs-as', ['function', 'out'], ['role', 'in']),
		lineOf('upload', ['page', 'bytes'], ['bucket', 'in'], { label: { text: 'signed url' } }),
	];
	return { version: 1, nodes, connections, ...extra };
}

function lineListOf(diagram, registryUsed = registry) {
	const geometry = diagramGeometryEstimateBuild(diagram, { registry: registryUsed });
	const keyOf = (endpoint) => endpointKeyOf(endpoint);
	return diagram.connections.map((connection) => {
		const a = geometry.endOf(connection, 'source');
		const b = geometry.endOf(connection, 'target');
		const ends = { sourceX: a.x, sourceY: a.y, sourcePosition: a.side, targetX: b.x, targetY: b.y, targetPosition: b.side };
		return { id: connection.id, d: routeResolve('step', connection.route ?? null, ends).d, sourceKey: keyOf(connection.source), targetKey: keyOf(connection.target), connection };
	});
}

// the stretches of a line over a card it does not end at
function overCardListGet(diagram) {
	const geometry = diagramGeometryEstimateBuild(diagram, { registry });
	const out = [];
	for (const line of lineListOf(diagram)) {
		const pointList = routePathPolylineGet(line.d);
		for (const node of diagram.nodes) {
			if (node.id === line.connection.source.nodeId || node.id === line.connection.target.nodeId) continue;
			const rect = geometry.rectOf(node.id);
			for (let index = 1; index < pointList.length; index += 1) {
				const [p, q] = [pointList[index - 1], pointList[index]];
				if (Math.max(p.x, q.x) > rect.x && Math.min(p.x, q.x) < rect.x + rect.width && Math.max(p.y, q.y) > rect.y && Math.min(p.y, q.y) < rect.y + rect.height) out.push(`${line.id} over ${node.id}`);
			}
		}
	}
	return out;
}

test('layers: what a line goes to stands under what it comes from, a layer centered on the widest', () => {
	const { diagram, reportList } = diagramArrangeApply(systemBuild(), diagramArrangerLayers, { registry });
	assert.deepEqual(reportList.filter((report) => report.kind !== 'label'), []);
	const positionOf = (id) => diagram.nodes.find((node) => node.id === id).position;
	assert.equal(positionOf('page').y, 0);
	assert.ok(positionOf('api').y > positionOf('page').y + HEIGHT);
	assert.ok(positionOf('function').y > positionOf('api').y + HEIGHT);
	// table, bucket, role: one layer, side by side in the order of the data, centered under the function
	assert.equal(positionOf('table').y, positionOf('bucket').y);
	assert.ok(positionOf('table').x < positionOf('bucket').x && positionOf('bucket').x < positionOf('role').x);
	assert.equal(positionOf('function').x + WIDTH / 2, positionOf('bucket').x + WIDTH / 2);
	// the handles of the cards as a whole are turned: out of the bottom, into the top
	const sideOf = (nodeId, handleId) => diagram.nodes.find((node) => node.id === nodeId).handles.find((handle) => handle.id === handleId).anchor.side;
	assert.equal(sideOf('function', 'out'), 'bottom');
	assert.equal(sideOf('table', 'in'), 'top');
	assert.equal(diagramNormalize(diagram, registry).nodes.length, 6);
});

test('layers: no line lies on another or runs over a card, also one across several layers', () => {
	const { diagram } = diagramArrangeApply(systemBuild(), diagramArrangerLayers, { registry });
	const lineList = lineListOf(diagram);
	for (const line of lineList) {
		const pointList = routePathPolylineGet(line.d);
		for (let index = 1; index < pointList.length; index += 1) {
			const isStraight = Math.abs(pointList[index].x - pointList[index - 1].x) < 0.01 || Math.abs(pointList[index].y - pointList[index - 1].y) < 0.01;
			assert.ok(isStraight, `${line.id} has a slanted stretch`);
		}
	}
	assert.deepEqual(routeOverlapListGet(lineList), []);
	assert.deepEqual(overCardListGet(diagram), []);
	// the upload passes the api and the function: it has a route of its own
	assert.ok(diagram.connections.find((line) => line.id === 'upload').route.anchorList.length >= 2);
});

test('layers: cards placed apart keep their order in a layer; a locked card stays', () => {
	const base = systemBuild();
	const nodes = base.nodes.map((node) => (node.id === 'role' ? { ...node, position: { x: -400, y: 300 } } : node.id === 'table' ? { ...node, position: { x: 400, y: 300 } } : node.id === 'bucket' ? { ...node, position: { x: 0, y: 300 } } : node));
	const { diagram } = diagramArrangeApply({ ...base, nodes }, diagramArrangerLayers, { registry });
	const xOf = (id) => diagram.nodes.find((node) => node.id === id).position.x;
	assert.ok(xOf('role') < xOf('bucket') && xOf('bucket') < xOf('table'));
	const locked = { ...base, nodes: base.nodes.map((node) => (node.id === 'page' ? { ...node, position: { x: 900, y: 900 }, isPositionLocked: true } : node)) };
	assert.deepEqual(diagramArrangeApply(locked, diagramArrangerLayers, { registry }).diagram.nodes.find((node) => node.id === 'page').position, { x: 900, y: 900 });
});

test('layers: a layer an author gives holds, the others follow their lines, no layer left empty', () => {
	const base = systemBuild();
	// the role beside the page, the table moved two layers down past where the bucket stands
	const { diagram } = diagramArrangeApply(base, diagramArrangerLayers, { registry, layerById: { role: 0, table: 9 } });
	const yOf = (id) => diagram.nodes.find((node) => node.id === id).position.y;
	assert.equal(yOf('role'), yOf('page'));
	assert.ok(yOf('table') > yOf('bucket'));
	assert.ok(yOf('table') - yOf('bucket') < 3 * HEIGHT + 300, 'the layers given are numbered again: no empty layer between');
	assert.equal(diagramNormalize(diagram, registry).nodes.length, 6);
});

test('layers with a line spacing: the lines passing a card keep that far from it, and from each other, crossing none', () => {
	// a page above two cards side by side, three cards under them: every line from the page passes the middle layer
	const nodes = [
		cardOf('page', [['a', 'out', 'bottom'], ['b', 'out', 'bottom'], ['c', 'out', 'bottom']]),
		cardOf('left', [['in', 'in', 'top']], { size: { width: 420, height: HEIGHT } }), cardOf('right', [['in', 'in', 'top']]),
		cardOf('a', [['in', 'in', 'top']]), cardOf('b', [['in', 'in', 'top']]), cardOf('c', [['in', 'in', 'top']]),
	];
	const connections = [
		lineOf('to-left', ['page', 'a'], ['left', 'in']), lineOf('to-a', ['page', 'a'], ['a', 'in']),
		lineOf('to-b', ['page', 'b'], ['b', 'in']), lineOf('to-c', ['page', 'c'], ['c', 'in']), lineOf('to-right', ['page', 'c'], ['right', 'in']),
	];
	const SPACING = 24;
	const layerById = { page: 0, left: 1, right: 1, a: 2, b: 2, c: 2 };
	const { diagram } = diagramArrangeApply({ version: 1, nodes, connections }, diagramArrangerLayers, { registry, layerById, gapCard: 120, lineSpacing: SPACING });
	const geometry = diagramGeometryEstimateBuild(diagram, { registry });
	const lineList = lineListOf(diagram);
	assert.deepEqual(routeOverlapListGet(lineList), []);
	assert.deepEqual(overCardListGet(diagram), []);
	const verticalListOf = (line) => {
		const pointList = routePathPolylineGet(line.d);
		return pointList.slice(1).map((q, index) => [pointList[index], q]).filter(([p, q]) => Math.abs(p.x - q.x) < 0.01 && Math.abs(p.y - q.y) > 0.01).map(([p, q]) => ({ x: p.x, top: Math.min(p.y, q.y), bottom: Math.max(p.y, q.y) }));
	};
	for (const line of lineList) {
		const { connection } = line;
		for (const run of verticalListOf(line)) {
			// beside a card it passes (not one of its ends): that far from its sides
			for (const node of diagram.nodes) {
				if (node.id === connection.source.nodeId || node.id === connection.target.nodeId) continue;
				const rect = geometry.rectOf(node.id);
				if (run.bottom <= rect.y || run.top >= rect.y + rect.height) continue;
				const distance = Math.max(rect.x - run.x, run.x - (rect.x + rect.width));
				assert.ok(distance >= SPACING - 0.5, `${connection.id} runs ${distance} px beside ${node.id}`);
			}
		}
	}
	// two lines running beside each other past the middle layer stand that far apart
	const rectLeft = geometry.rectOf('left');
	const passList = lineList.filter((line) => !['to-left', 'to-right'].includes(line.id)).flatMap((line) => verticalListOf(line).filter((run) => run.top < rectLeft.y + HEIGHT && run.bottom > rectLeft.y).map((run) => run.x));
	passList.sort((a, b) => a - b);
	for (let index = 1; index < passList.length; index += 1) assert.ok(passList[index] - passList[index - 1] >= SPACING - 0.5, `${passList[index - 1]} and ${passList[index]} pass the middle layer side by side`);
	// and they stand evenly: in the gap between the two cards, each in the middle of what is beside it
	const rectRight = geometry.rectOf('right');
	const edgeList = [rectLeft.x + rectLeft.width, ...passList.filter((x) => x > rectLeft.x + rectLeft.width && x < rectRight.x), rectRight.x];
	assert.ok(edgeList.length > 2, 'a line passes between the two cards');
	const gapList = edgeList.slice(1).map((x, index) => x - edgeList[index]);
	assert.ok(Math.max(...gapList) - Math.min(...gapList) <= 2, `the tracks stand evenly between the cards: ${JSON.stringify(edgeList)}`);
	// and without a spacing, the arrangement is the one it always was: a track may pass 8 px from a card
	const plain = diagramArrangeApply({ version: 1, nodes, connections }, diagramArrangerLayers, { registry, layerById, gapCard: 120 }).diagram;
	assert.deepEqual(routeOverlapListGet(lineListOf(plain)), []);
});

test('layers with a line spacing: lines passing one gap between two cards stand in it evenly, each in the middle of its neighbors', () => {
	const nodes = [
		cardOf('page', [['a', 'out', 'bottom'], ['b', 'out', 'bottom'], ['c', 'out', 'bottom']], { size: { width: 300, height: HEIGHT } }),
		cardOf('left', [], { size: { width: 700, height: HEIGHT } }), cardOf('right', [], { size: { width: 700, height: HEIGHT } }),
		cardOf('a', [['in', 'in', 'top']]), cardOf('b', [['in', 'in', 'top']]), cardOf('c', [['in', 'in', 'top']]),
	];
	const connections = [lineOf('to-a', ['page', 'a'], ['a', 'in']), lineOf('to-b', ['page', 'b'], ['b', 'in']), lineOf('to-c', ['page', 'c'], ['c', 'in'])];
	const { diagram } = diagramArrangeApply({ version: 1, nodes, connections }, diagramArrangerLayers, { registry, layerById: { page: 0, left: 1, right: 1, a: 2, b: 2, c: 2 }, gapCard: 200, lineSpacing: 20 });
	const geometry = diagramGeometryEstimateBuild(diagram, { registry });
	const [rectLeft, rectRight] = [geometry.rectOf('left'), geometry.rectOf('right')];
	const xList = lineListOf(diagram).map((line) => {
		const pointList = routePathPolylineGet(line.d);
		const run = pointList.slice(1).map((q, index) => [pointList[index], q]).find(([p, q]) => Math.abs(p.x - q.x) < 0.01 && Math.min(p.y, q.y) < rectLeft.y && Math.max(p.y, q.y) > rectLeft.y + HEIGHT);
		return run[0].x;
	}).sort((a, b) => a - b);
	const edgeList = [rectLeft.x + rectLeft.width, ...xList, rectRight.x];
	const gapList = edgeList.slice(1).map((x, index) => x - edgeList[index]);
	assert.ok(Math.max(...gapList) - Math.min(...gapList) <= 4, `evenly: ${JSON.stringify(edgeList)}`);
});

test('a label along its line: turned by the angle of the line there, never upside down; placed on a stretch long enough for its words', async () => {
	const { labelAngleOf, pathLabelPlaceOf, routePolylineStretchAt } = await import('./DiagramRoute.js');
	assert.equal(labelAngleOf(1, 0), 0);
	assert.equal(labelAngleOf(-1, 0), 0);
	assert.equal(labelAngleOf(0, 1), 90);
	assert.equal(labelAngleOf(0, -1), 90);
	assert.equal(labelAngleOf(1, 1), 45);
	assert.equal(labelAngleOf(-1, 1), -45);
	assert.equal(labelAngleOf(0.01, 1), 90);
	// a stretch: its direction, how far it goes on either side of the point
	const polyline = [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 0, y: 200 }, { x: 50, y: 200 }];
	const stretch = routePolylineStretchAt(polyline, 0.4);
	assert.deepEqual([stretch.dx, stretch.dy, Math.round(stretch.before), Math.round(stretch.after)], [0, 1, 100, 100]);
	// on a drawn path (anything answering getTotalLength, getPointAtLength): level unless along
	const pathOf = (pointList) => ({ getTotalLength: () => routePolylineLengthGet(pointList), getPointAtLength: (at) => routePolylinePointAt(pointList, at / routePolylineLengthGet(pointList)) });
	assert.deepEqual(pathLabelPlaceOf(pathOf(polyline), { position: 0.4 }), { x: 0, y: 100, angle: 0 });
	assert.deepEqual(pathLabelPlaceOf(pathOf(polyline), { position: 0.4, orientation: 'along' }), { x: 0, y: 100, angle: 90 });
	// forced along, placed: not on the short level stretch past the corner, but down the long vertical
	// one, the place as tall as its words are long, clear of the corner
	const text = 'a label of some words';
	const lineList = [{ id: 'l', d: 'M 0 0 L 0 400 L 30 400', text, position: 0.97, orientation: 'alongForce' }];
	const part = labelPositionListPlace({ rectList: [], lineList }).positionById.l;
	const at = routePolylinePointAt([{ x: 0, y: 0 }, { x: 0, y: 400 }, { x: 30, y: 400 }], part);
	assert.equal(at.x, 0);
	assert.ok(at.y > labelBandWidthOf([text]) / 2 && at.y < 400 - labelBandWidthOf([text]) / 2 + 16, `at ${at.y}`);
	// a line shorter than its words: along, it stays level (it would run into the cards at its ends); forced, it is turned
	const short = [{ x: 0, y: 0 }, { x: 0, y: 60 }];
	assert.deepEqual(pathLabelPlaceOf(pathOf(short), { position: 0.5, text, orientation: 'along' }), { x: 0, y: 30, angle: 0 });
	assert.deepEqual(pathLabelPlaceOf(pathOf(short), { position: 0.5, text, orientation: 'alongForce' }), { x: 0, y: 30, angle: 90 });
	assert.deepEqual(pathLabelPlaceOf(pathOf(polyline), { position: 0.4, text: 'reads', orientation: 'along' }), { x: 0, y: 100, angle: 90 });
	// placed level there: as wide as its words, not as tall
	const shortPlaced = labelPositionListPlace({ rectList: [{ id: 'card', x: -100, y: -30, width: 200, height: 30 }], lineList: [{ id: 's', d: 'M 0 0 L 0 60', text, orientation: 'along' }] });
	assert.ok(shortPlaced.positionById.s >= 0);
	// level, nothing keeps it off the corner: it stays near where it was asked to stand
	const partLevel = labelPositionListPlace({ rectList: [], lineList: [{ ...lineList[0], orientation: undefined }] }).positionById.l;
	assert.ok(partLevel > part, `${partLevel} after ${part}`);
});

test('a label says how its words stand: level or along, nothing else; a mark with a long name is estimated a line taller', async () => {
	const { cardMarkHeightEstimate, CARD_MARK_HEIGHT } = await import('./CardMarkData.js');
	const diagramOf = (label) => ({ version: 1, nodes: [cardOf('a', [['out', 'out', 'right']]), cardOf('b', [['in', 'in', 'left']])], connections: [lineOf('ab', ['a', 'out'], ['b', 'in'], { label })] });
	assert.equal(diagramNormalize(diagramOf({ text: 'reads', orientation: 'along' }), registry).connections[0].label.orientation, 'along');
	assert.equal(diagramNormalize(diagramOf({ text: 'reads' }), registry).connections[0].label.orientation, undefined);
	assert.throws(() => diagramNormalize(diagramOf({ text: 'reads', orientation: 'sideways' }), registry), /orientation is one of horizontal, along, alongForce/);
	// every label of a diagram turned by its defaults
	assert.equal(diagramNormalize({ ...diagramOf({ text: 'reads' }), defaults: { connection: { label: { orientation: 'along' } } } }, registry).connections[0].label.orientation, 'along');
	assert.equal(cardMarkHeightEstimate('the user pool'), CARD_MARK_HEIGHT);
	assert.equal(cardMarkHeightEstimate('{prefix}--account-api'), CARD_MARK_HEIGHT + 17);
	assert.equal(cardMarkHeightEstimate('a very long name of a thing that would take three lines or more'), CARD_MARK_HEIGHT + 17);
});

test('layers: a handle on a part of a card keeps its side; a handle on a mark is turned and drawn on its shape', () => {
	const table = { id: 'rows', renderer: { type: 'table' }, position: { x: 0, y: 0 }, size: { width: 240, height: 'auto' }, data: { name: 'rows', fields: [{ id: 'name', label: 'Name' }], rows: [{ id: 'a', name: 'a' }] }, handles: [{ id: 'a', direction: 'out', anchor: { target: 'row/a', side: 'right' } }] };
	const mark = { id: 'mark', renderer: { type: 'mark' }, position: { x: 0, y: 0 }, size: { width: WIDTH, height: 'auto' }, data: {}, handles: [{ id: 'in', direction: 'in', anchor: { side: 'left' } }] };
	const { diagram } = diagramArrangeApply({ version: 1, nodes: [table, mark], connections: [lineOf('a', ['rows', 'a'], ['mark', 'in'])] }, diagramArrangerLayers, { registry: markRegistry });
	assert.equal(diagram.nodes[0].handles[0].anchor.side, 'right');
	assert.equal(diagram.nodes[1].handles[0].anchor.side, 'top');
	// the end of the line is the top of the round mark, in the middle of the node
	const geometry = diagramGeometryEstimateBuild(diagram, { registry: markRegistry });
	const end = geometry.endOf(diagram.connections[0], 'target');
	const rect = geometry.rectOf('mark');
	assert.deepEqual({ x: end.x, y: end.y }, { x: rect.x + WIDTH / 2, y: rect.y });
	// drawn on the shape, and under the words for a handle at the bottom; written on the node as a whole
	const node = diagramNormalize(diagram, markRegistry).nodes[1];
	assert.equal(node.handles[0].anchor.target, 'body');
	assert.equal(handleAnchorDrawnOf(node, node.handles[0]), 'mark');
	assert.equal(handleAnchorDrawnOf(node, { anchor: { target: 'body', side: 'bottom', offset: 0.5 } }), 'foot');
});

test('a diagram of marks is arranged as one of cards, no line on another; a display written on a node is refused', () => {
	const base = systemBuild();
	const diagram = { ...base, nodes: base.nodes.map(({ size: _size, ...node }) => ({ ...node, renderer: { type: 'mark' }, data: { title: node.id } })) };
	assert.ok(diagramNormalize(diagram, markRegistry).nodes.every((node) => node.sizeDefault.height === 102));
	const { diagram: arranged } = diagramArrangeApply(diagram, diagramArrangerLayers, { registry: markRegistry });
	assert.deepEqual(routeOverlapListGet(lineListOf(arranged, markRegistry)), []);
	// a diagram written when a node had a display of its own (a mark now is a kind) is told so
	assert.throws(() => diagramNormalize({ ...base, nodes: [{ ...base.nodes[0], display: 'simple' }, ...base.nodes.slice(1)] }, registry), /page\.display is not read/);
	assert.throws(() => diagramNormalize({ ...base, defaults: { node: { display: 'simple' } } }, registry), /defaults\.node is not read/);
});

test('a handle on a round mark stands on its outline', () => {
	const rect = { left: 0, top: 0, width: 100, height: 100 };
	assert.deepEqual(anchorPointOnOutline(rect, 'top', 0.5, 'ellipse'), { x: 50, y: 0 });
	const point = anchorPointOnOutline(rect, 'right', 0.2, 'ellipse');
	assert.equal(point.y, 20);
	assert.ok(Math.abs(Math.hypot(point.x - 50, point.y - 50) - 50) < 1e-9);
	assert.deepEqual(anchorPointOnOutline(rect, 'right', 0.2, 'rect'), { x: 100, y: 20 });
	// a cylinder: its walls are straight, its caps elliptic
	assert.deepEqual(anchorPointOnOutline(rect, 'left', 0.3, 'cylinder'), { x: 0, y: 30 });
	assert.ok(anchorPointOnOutline(rect, 'top', 0.1, 'cylinder').y > 0);
	const node = { size: { width: 140, height: 'auto' } };
	const rectNode = { x: 0, y: 0, width: 140, height: 98 };
	assert.deepEqual(cardMarkRectOf(rectNode, node.size), { x: 40, y: 0, width: 60, height: 60 });
	// at the bottom of a mark: under its words, at the width of its shape
	assert.deepEqual(anchorPointEstimate(node, cardMarkContractBuild({ shape: 'tile' }), rectNode, { side: 'bottom', offset: 0.25 }), { x: 55, y: 98 });
	assert.deepEqual(anchorPointEstimate(node, cardMarkContractBuild({ shape: 'circle' }), rectNode, { side: 'left', offset: 0.5 }), { x: 40, y: 30 });
	// a card: the side of its rectangle, as ever
	assert.deepEqual(anchorPointEstimate(node, cardDiagramNodeRegistry.kindByType['card-note'].contract, rectNode, { side: 'bottom', offset: 0.25 }), { x: 35, y: 98 });
});

test('the lanes arrangers keep the cards and route the lines, down the rows or across the columns', () => {
	const placed = diagramArrangeApply(systemBuild(), diagramArrangerLayers, { registry }).diagram;
	const bare = { ...placed, connections: placed.connections.map(({ route: _route, ...rest }) => rest) };
	const down = diagramArrangeApply(bare, diagramArrangerLanesDown, { registry });
	assert.deepEqual(down.diagram.nodes.map((node) => node.position), bare.nodes.map((node) => node.position));
	assert.deepEqual(routeOverlapListGet(lineListOf(down.diagram)), []);
	const across = diagramArrangeApply(bare, diagramArrangerLanesAcross, { registry });
	assert.deepEqual(across.diagram.nodes.map((node) => node.position), bare.nodes.map((node) => node.position));
	// a quarter turn twice is no turn
	const route = { anchorList: [{ id: 'a1', along: 1, x: 3, y: -7, handleIn: 'x+', handleOut: 'y-' }], source: { handle: 'y+' } };
	assert.deepEqual(routeTurn(routeTurn(route)), route);
	assert.deepEqual(routeTurn(route).anchorList[0], { id: 'a1', along: 1, x: -7, y: 3, handleIn: 'y+', handleOut: 'x-' });
});

test('lanes-across with a band of labels: the labels of the lines leaving a column stand one under another beside it, no lane in the band', () => {
	const cardTall = (id, x, side, offsetList) => ({ id, renderer: { type: 'card-brief' }, position: { x, y: 0 }, size: { width: WIDTH, height: 240 }, data: { title: id, icon: 'database' },
		handles: offsetList.map((offset, index) => ({ id: `h${index}`, direction: side === 'right' ? 'out' : 'in', anchor: { side, offset } })) });
	const nodes = [cardTall('left', 0, 'right', [0.2, 0.4, 0.6, 0.8]), cardTall('right', 420, 'left', [0.8, 0.6, 0.4, 0.2])];
	const connections = [0, 1, 2, 3].map((index) => ({ id: `l${index}`, source: { nodeId: 'left', handleId: `h${index}` }, target: { nodeId: 'right', handleId: `h${index}` }, renderer: { type: 'smoothstep' }, label: { text: `rule ${index}` } }));
	const { diagram } = diagramArrangeApply({ version: 1, nodes, connections }, diagramArrangerLanesAcross, { registry, laneMargin: 10, labelBand: 90 });
	// every lane stands past the band (the right of the card, 160, and 90 more)
	for (const connection of diagram.connections) {
		const lane = 420 + connection.route.anchorList[0].x;
		assert.ok(lane >= 160 + 90 - 0.5, `${connection.id}: lane at ${lane}`);
	}
	// each label at the middle of the band: as far from where its line leaves, the same x for all
	assert.deepEqual(diagram.connections.map((connection) => connection.label.distance), [45, 45, 45, 45]);
	const geometry = diagramGeometryEstimateBuild(diagram, { registry });
	const xList = diagram.connections.map((connection) => {
		const [source, target] = [geometry.endOf(connection, 'source'), geometry.endOf(connection, 'target')];
		const d = routeResolve('smoothstep', connection.route, { sourceX: source.x, sourceY: source.y, sourcePosition: source.side, targetX: target.x, targetY: target.y, targetPosition: target.side }).d;
		const polyline = routePathPolylineGet(d);
		return Math.round(routePolylinePointAt(polyline, labelLengthOf(routePolylineLengthGet(polyline), connection.label) / routePolylineLengthGet(polyline)).x);
	});
	assert.deepEqual(new Set(xList), new Set([205]));
	// a band as wide as its labels (labelBand: true): the middle of the widest label and its room
	const { diagram: auto } = diagramArrangeApply({ version: 1, nodes, connections }, diagramArrangerLanesAcross, { registry, laneMargin: 10, labelBand: true });
	assert.deepEqual(new Set(auto.connections.map((connection) => connection.label.distance)), new Set([labelBandWidthOf(['rule 0']) / 2]));
	// arranged again without the band: the labels are placed along their lines as ever, the distance gone
	const { diagram: plain } = diagramArrangeApply(diagram, diagramArrangerLanesAcross, { registry, laneMargin: 10 });
	assert.ok(plain.connections.every((connection) => connection.label.distance === undefined && typeof connection.label.position === 'number'));
});

test('lanes-across with a margin: a line turns that far from its card, and from its end when the end stands past the card (after the words of an icon node)', () => {
	const iconOf = (id, x, y, handles) => ({ id, renderer: { type: 'card-icon' }, position: { x, y }, size: { width: 200, height: 36 }, data: { title: id }, handles });
	const nodes = [
		iconOf('a', 0, 0, [{ id: 'out', anchor: { target: 'text', side: 'right' } }]),
		iconOf('b', 0, 60, [{ id: 'out', anchor: { target: 'body', side: 'right' } }]),
		iconOf('c', 300, 100, [{ id: 'in', anchor: { target: 'icon', side: 'left' } }]),
	];
	const connections = ['a', 'b'].map((id) => ({ id: `${id}>c`, source: { nodeId: id, handleId: 'out' }, target: { nodeId: 'c', handleId: 'in' }, renderer: { type: 'smoothstep' } }));
	const { diagram } = diagramArrangeApply({ version: 1, nodes, connections }, diagramArrangerLanesAcross, { registry, laneMargin: 20 });
	// the words of a fill their card: its end is 12 px past it, so no lane stands nearer the column than 200 + 12 + 20
	const laneList = diagram.connections.map((connection) => 300 + connection.route.anchorList[0].x);
	for (const lane of laneList) assert.ok(lane >= 232 - 0.5 && lane <= 280 + 0.5, String(lane));
	assert.equal(new Set(laneList).size, 2);
});

// card-diagram-impl.md#the-label-of-a-line: a label whose position the author set is out of the reach of
// every arranger; a free one is placed as ever, keeping clear of it
test('a label whose position is set is placed by no arranger: dropped at the gate, fixed for the placer, kept out of a band', () => {
	// the gate: whatever an arranger answers for a set label is dropped, for any arranger
	const diagram = systemBuild();
	diagram.connections = diagram.connections.map((connection) => (connection.id === 'upload' ? { ...connection, label: { text: 'signed url', position: 0.2, isPositionSet: true } } : { ...connection, label: { text: connection.id } }));
	const answerAll = { id: 'all', label: 'All', arrange: (value) => ({ labelPositionById: Object.fromEntries(value.connections.map((connection) => [connection.id, 0.9])), labelDistanceById: { upload: 30, call: 30 } }) };
	const run = diagramArrangeRun(diagram, answerAll, { geometry: diagramGeometryEstimateBuild(diagram, { registry }) });
	assert.equal('upload' in run.labelPositionById, false);
	assert.equal('upload' in run.labelDistanceById, false);
	assert.equal(run.labelPositionById.call, 0.9);
	// the arrangers placing labels: the set label stays as written, the others are placed
	for (const arranger of [diagramArrangerLayers, diagramArrangerLanesDown, diagramArrangerLanesAcross]) {
		const { diagram: arranged } = diagramArrangeApply(diagram, arranger, { registry });
		assert.deepEqual(arranged.connections.find((connection) => connection.id === 'upload').label, { text: 'signed url', position: 0.2, isPositionSet: true }, arranger.id);
	}
	// the placer: a set label does not move, and a free one on the same run keeps clear of it
	const line = (id, extra) => ({ id, d: 'M 0 20 L 400 20', text: 'a label', ...extra });
	const placed = labelPositionListPlace({ lineList: [line('set', { positionFixed: 0.5 }), line('free', { position: 0.5 })] });
	assert.equal('set' in placed.positionById, false);
	assert.ok(Math.abs(placed.positionById.free - 0.5) > 0.1, `the free one moved off: ${placed.positionById.free}`);
	// a band of labels holds the free labels, never the set one
	const cardTall = (id, x, side, offsetList) => ({ id, renderer: { type: 'card-brief' }, position: { x, y: 0 }, size: { width: WIDTH, height: 240 }, data: { title: id, icon: 'database' },
		handles: offsetList.map((offset, index) => ({ id: `h${index}`, direction: side === 'right' ? 'out' : 'in', anchor: { side, offset } })) });
	const nodes = [cardTall('left', 0, 'right', [0.2, 0.4, 0.6, 0.8]), cardTall('right', 420, 'left', [0.8, 0.6, 0.4, 0.2])];
	const connections = [0, 1, 2, 3].map((index) => ({ id: `l${index}`, source: { nodeId: 'left', handleId: `h${index}` }, target: { nodeId: 'right', handleId: `h${index}` }, renderer: { type: 'smoothstep' }, label: index === 1 ? { text: 'rule 1', position: 0.8, isPositionSet: true } : { text: `rule ${index}` } }));
	const { diagram: banded } = diagramArrangeApply({ version: 1, nodes, connections }, diagramArrangerLanesAcross, { registry, laneMargin: 10, labelBand: true });
	assert.deepEqual(banded.connections.map((connection) => connection.label.distance), [labelBandWidthOf(['rule 0']) / 2, undefined, labelBandWidthOf(['rule 2']) / 2, labelBandWidthOf(['rule 3']) / 2]);
	assert.deepEqual(banded.connections[1].label, { text: 'rule 1', position: 0.8, isPositionSet: true });
});

test('a node a container holds is placed by its container: no arranger moves it', () => {
	const diagram = systemBuild();
	diagram.nodes = [...diagram.nodes, { id: 'stack', renderer: { type: 'card-stack' }, position: { x: 0, y: 400 }, size: { width: 320, height: 'auto' }, data: { title: 'Stack' }, contain: { nodeIdList: ['table', 'role'] } }];
	const moveAll = { id: 'move-all', label: 'Move all', arrange: (value) => ({ positionById: Object.fromEntries(value.nodes.map((node) => [node.id, { x: 1, y: 1 }])) }) };
	const run = diagramArrangeRun(diagram, moveAll, { geometry: diagramGeometryEstimateBuild(diagram, { registry }) });
	assert.equal('table' in run.positionById, false);
	assert.equal('role' in run.positionById, false);
	assert.ok('stack' in run.positionById && 'page' in run.positionById);
});
