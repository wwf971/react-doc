import assert from 'node:assert/strict';
import test from 'node:test';
import { connectAnswerOf, connectEntryListOf, connectHandlePick, connectNodeTakes, connectOf, connectPlaceOf, connectSideFacing } from './DiagramConnectCreate.js';
import { cardDiagramNodeRegistry } from './card-diagram-node-registry.js';
import { DiagramEditStore } from './DiagramEditStore.js';

const handleOut = { id: 'out', direction: 'out', anchor: { side: 'right' } };
const handleIn = { id: 'in', direction: 'in', anchor: { side: 'left' } };
const handleBoth = { id: 'both', direction: 'both', anchor: { side: 'bottom' } };
const from = { nodeId: 'a', handleId: 'out' };

test('a line out of a handle wants a node taking its end; one into a handle, its start; both ways, the end first', () => {
	assert.deepEqual(connectOf({ handle: handleOut, from, position: { x: 1, y: 2 } }).roleList, ['target']);
	assert.deepEqual(connectOf({ handle: handleIn, from: { nodeId: 'a', handleId: 'in' }, position: { x: 1, y: 2 } }).roleList, ['source']);
	assert.deepEqual(connectOf({ handle: handleBoth, from: { nodeId: 'a', handleId: 'both' }, position: { x: 1, y: 2 } }).roleList, ['target', 'source']);
	assert.equal(connectOf({ handle: undefined, from, position: { x: 0, y: 0 } }), null);
	assert.equal(connectOf({ handle: handleOut, from, position: null }), null);
	assert.deepEqual(connectOf({ handle: handleOut, from, position: { x: 1, y: 2 }, fromPoint: { x: 0, y: 0 } }).fromPoint, { x: 0, y: 0 });
	// the node the line comes from goes with it, for a source of the host to read
	assert.equal(connectOf({ handle: handleOut, from, position: { x: 1, y: 2 }, fromNode: { id: 'a', data: { title: 'Start' } } }).fromNode.data.title, 'Start');
});

test('the handle taking the line: of that way only before both ways, on the side facing where the line comes from', () => {
	const connect = connectOf({ handle: handleOut, from, position: { x: 300, y: 100 }, fromPoint: { x: 100, y: 100 } });
	assert.equal(connectSideFacing(connect, 'target'), 'left');
	const node = { id: 'n', handles: [{ id: 'b', direction: 'both', anchor: { side: 'left' } }, { id: 'i2', direction: 'in', anchor: { side: 'top' } }, { id: 'i', direction: 'in', anchor: { side: 'left' } }, { id: 'o', direction: 'out', anchor: { side: 'right' } }] };
	assert.deepEqual(connectHandlePick(node, connect), { handleId: 'i', role: 'target' });
	// the line comes from below: a handle on the bottom is preferred among those of one way
	const below = connectOf({ handle: handleOut, from, position: { x: 100, y: 100 }, fromPoint: { x: 100, y: 400 } });
	assert.equal(connectSideFacing(below, 'target'), 'bottom');
	assert.deepEqual(connectHandlePick({ id: 'n', handles: [{ id: 'l', direction: 'in', anchor: { side: 'left' } }, { id: 'd', direction: 'in', anchor: { side: 'bottom' } }] }, below), { handleId: 'd', role: 'target' });
	// a node only sending takes no end of a line: none; a handle of both ways, a start, takes a line into one
	assert.equal(connectHandlePick({ id: 'n', handles: [handleOut] }, connect), null);
	assert.equal(connectNodeTakes({ id: 'n', handles: [] }, connect), false);
	const into = connectOf({ handle: handleIn, from: { nodeId: 'a', handleId: 'in' }, position: { x: 0, y: 0 } });
	assert.deepEqual(connectHandlePick({ id: 'n', handles: [handleIn, handleBoth] }, into), { handleId: 'both', role: 'source' });
});

test('the node is placed so that its handle stands where the line was let go', () => {
	const point = { x: 500, y: 300 };
	// on the left of its body, half way down: its left edge at the point, its middle at its height
	assert.deepEqual(connectPlaceOf({ id: 'n', size: { width: 200, height: 60 }, handles: [handleIn] }, 'in', point), { x: 500, y: 270 });
	// on the right: its right edge at the point
	assert.deepEqual(connectPlaceOf({ id: 'n', size: { width: 200, height: 60 }, handles: [handleOut] }, 'out', point), { x: 300, y: 270 });
	// on its header: at the head of the card, whatever its height
	assert.deepEqual(connectPlaceOf({ id: 'n', size: { width: 250, height: 'auto' }, handles: [{ id: 'h', direction: 'in', anchor: { target: 'header', side: 'left' } }] }, 'h', point, { sizeDefault: { width: 250, height: 160 } }), { x: 500, y: 280 });
	// on the top, a quarter along: that place of its top edge at the point
	assert.deepEqual(connectPlaceOf({ id: 'n', size: { width: 200, height: 60 }, handles: [{ id: 't', direction: 'in', anchor: { side: 'top', offset: 0.25 } }] }, 't', point), { x: 450, y: 300 });
	// no size written: the size its kind gives
	assert.deepEqual(connectPlaceOf({ id: 'n', handles: [handleIn] }, 'in', point, { sizeDefault: { width: 170, height: 48 } }), { x: 500, y: 276 });
});

test('the kinds offered for a line are those whose new node takes it; never a connection of two free ends', () => {
	const connect = connectOf({ handle: handleOut, from, position: { x: 0, y: 0 } });
	const idList = connectEntryListOf(cardDiagramNodeRegistry, connect).map(entry => entry.id);
	assert.ok(idList.includes('card-note'));
	assert.ok(!idList.includes('connection'));
	// a table starts with no handle, a label too: nothing takes the line on them
	assert.ok(!idList.includes('table'));
	assert.ok(!idList.includes('card-label'));
	for (const id of idList) {
		const entry = cardDiagramNodeRegistry.createEntryList.find(one => one.id === id);
		assert.ok(connectNodeTakes(entry.create(prefix => prefix), connect), id);
	}
	assert.deepEqual(connectEntryListOf(cardDiagramNodeRegistry, null), []);
});

test('what a choice made for the line: the node it names, else the first new node taking it', () => {
	const connect = connectOf({ handle: handleOut, from, position: { x: 0, y: 0 } });
	const nodeList = [{ id: 'a', handles: [handleOut] }, { id: 'x', handles: [handleOut] }, { id: 'y', handles: [handleIn] }];
	assert.deepEqual(connectAnswerOf(undefined, nodeList, new Set(['a']), connect), { nodeId: 'y' });
	assert.deepEqual(connectAnswerOf('x', nodeList, new Set(['a']), connect), { nodeId: 'x' });
	assert.deepEqual(connectAnswerOf({ nodeId: 'x', handleId: 'out', label: 'then' }, nodeList, new Set(['a']), connect), { nodeId: 'x', handleId: 'out', label: 'then' });
	assert.equal(connectAnswerOf(undefined, nodeList, new Set(['a', 'x', 'y']), connect), null);
});

function storeOf() {
	const source = { version: 1, nodes: [
		{ id: 'a', renderer: { type: 'card-note' }, position: { x: 0, y: 0 }, size: { width: 170, height: 48 }, data: { title: 'Start' }, handles: [handleOut, { id: 'one', direction: 'out', attachPolicy: 'single', anchor: { side: 'bottom' } }] },
		{ id: 'label', renderer: { type: 'card-label' }, position: { x: 0, y: 200 }, data: { title: 'Words' }, handles: [] },
	], connections: [] };
	return new DiagramEditStore(JSON.stringify(source), 'diagram', undefined, cardDiagramNodeRegistry);
}

test('a node made for a line let go is moved to it and joined, in one step an undo takes back whole', () => {
	const store = storeOf();
	const connect = connectOf({ handle: store.handleGet('a', 'out'), from, position: { x: 400, y: 24 }, fromPoint: { x: 170, y: 24 } });
	store.createOpen({ x: 400, y: 24 }, { connect });
	assert.deepEqual(store.create.connect.roleList, ['target']);
	store.createClose();
	let lineId = null;
	store.stepJoin(() => {
		const nodeId = store.nodeAdd('card-note', connect.position);
		lineId = store.connectJoin(connect, { nodeId, label: 'then' });
	});
	const note = store.nodes.find(node => node.id !== 'a' && node.id !== 'label');
	const line = store.connectionGet(lineId);
	assert.deepEqual(line.source, from);
	assert.deepEqual(line.target, { nodeId: note.id, handleId: 'in' });
	assert.deepEqual(line.label, { text: 'then' });
	// its in handle (left, half way down the note as its kind reckons its height) where the line was let go
	const height = cardDiagramNodeRegistry.kindByType['card-note'].contract.sizeEstimate(note).height;
	assert.equal(note.position.x, 400);
	assert.equal(note.position.y, Math.round(24 - height / 2));
	assert.equal(store.selection?.nodeId, note.id);
	assert.equal(store.undo(), true);
	assert.equal(store.nodes.length, 2);
	assert.equal(store.connections.length, 0);
	assert.equal(store.redo(), true);
	assert.equal(store.connections.length, 1);
});

test('a node taking no such line is said so and gets no line; a handle named is used when it takes the line', () => {
	const store = storeOf();
	const connect = connectOf({ handle: store.handleGet('a', 'out'), from, position: { x: 400, y: 0 } });
	assert.equal(store.connectJoin(connect, { nodeId: 'label' }), null);
	assert.match(store.message, /Words has no handle that takes this line/);
	assert.equal(store.connections.length, 0);
	let nodeId = null;
	store.stepJoin(() => { nodeId = store.nodeAdd('card-note', connect.position); });
	assert.equal(store.connectJoin(connect, { nodeId, handleId: 'out' }), null, 'an out handle takes no end of a line');
	assert.ok(store.connectJoin(connect, { nodeId, handleId: 'in' }));
	assert.equal(store.connections.length, 1);
});
