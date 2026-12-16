import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { StoreContext } from '../../../../main/frontend/src/store/context.js';
import { ValueMenu } from './DiagramValueControls.jsx';
import { cardDiagramNodeRegistry } from './card-diagram-node-registry.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { DiagramEditStore } from './DiagramEditStore.js';
import { cardModelBuild } from './DiagramEditCardModel.js';
import { CardCell } from './TableCard.jsx';
import { fieldOfRow, nodePropertyListGet } from './TableCardSchema.js';
import { DiagramERStore, diagramViewStateGet } from './DiagramERStore.js';
import { powerAutomateSourceDefaultCreate } from '../power-platform/PowerAutomateNodeSource.js';
import { businessRuleSourceDefaultCreate } from '../power-platform/BusinessRuleNodeSource.js';
import { diagramNormalize, endpointIsDangling } from './DiagramERData.js';
import { diagramRemovalOf } from './DiagramRemove.js';
import { dataverseEntityNodeRegistry, powerPlatformNodeRegistry } from '../power-platform/power-platform-node-registry.js';

// the engine is tested on the registry of the Power Platform series, which
// holds every card variant (fixed fields, resource fields, authored fields)
const registry = powerPlatformNodeRegistry;

function sourceCreate() {
	return JSON.stringify({ version: 1, nodes: [
		{ id: 'table', renderer: { type: 'dataverse-table' }, data: { name: 'Table', columns: [{ id: 'email', name: 'Email', type: 'Text' }, { id: 'phone', name: 'Phone', type: 'Text' }] }, handles: [{ id: 'email-out', direction: 'out', anchor: { target: 'column/email', side: 'right' } }] },
		{ id: 'choice', renderer: { type: 'dataverse-choice' }, data: { name: 'Choice', columns: [{ id: 'value' }] }, handles: [{ id: 'header-in', direction: 'in', anchor: { target: 'header', side: 'left' } }] },
	], connections: [{ id: 'link', source: { nodeId: 'table', handleId: 'email-out' }, target: { nodeId: 'choice', handleId: 'header-in' } }] });
}

const positionGet = (nodeId, handleId) => ({ x: 100, y: 50, side: /left|in$/.test(handleId) ? 'left' : 'right' });

test('resource starters edit fields and rows, restore cells, and reject invalid drafts', () => {
	for (const source of [powerAutomateSourceDefaultCreate(), businessRuleSourceDefaultCreate()]) {
		const store = new DiagramEditStore('# Keep this comment\n' + source.raw, 'diagram', undefined, registry);
		const node = store.nodes[0];
		store.select(node.id);
		assert.equal(store.rowSelected, undefined);
		const rowId = store.rowInsert(node.id);
		assert.ok(rowId);
		assert.equal(store.selection.rowId, rowId);
		store.cellStart(node.id, rowId, 'value');
		assert.equal(store.fieldSet(node.id, rowId, 'value', 'Configured'), true);
		store.cellCancel();
		assert.equal(store.rowGet(node.id, rowId).value, '');
		assert.equal(store.fieldSet(node.id, null, 'kind', 'invalid'), false);
		assert.match(store.message, /unsupported value/);
		assert.equal(store.rowRemove(node.id, rowId), true);
		assert.equal(store.isDirty, false);
		assert.match(store.rawDraft, /^# Keep this comment/);
	}
});

test('cell draft and selection are independent; Escape restores dirty state', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	store.cellStart('table', 'email', 'name');
	store.fieldSet('table', 'email', 'name', 'Work email');
	assert.equal(store.isDirty, true);
	assert.deepEqual({ ...store.selection }, { nodeId: 'table', rowId: 'email', fieldId: 'name', connectionId: null, propId: null });
	assert.equal(store.cardTab, 'cell');
	assert.equal(store.isCardShown, false);
	store.cellCancel();
	assert.equal(store.isDirty, false);
	assert.equal(store.rawDraft, store.rawInitial);
	assert.equal(store.isCardShown, true);
	store.select('table');
	assert.equal(store.selection.rowId, null);
	assert.equal(store.cardTab, 'table');
	store.cellStart('table', 'email', 'name');
	store.fieldSet('table', 'email', 'name', 'Draft retained');
	const draft = store.rawDraft;
	store.selectionClear();
	assert.equal(store.selection, null);
	assert.equal(store.cell, null);
	assert.equal(store.rawDraft, draft);
	assert.equal(store.isDirty, true);
});

test('rows are inserted at an index, moved, and removed with their handles detaching connections', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	const id = store.rowInsert('table', 0);
	assert.equal(store.rowsGet(store.nodeGet('table'))[0].id, id);
	assert.equal(store.rowMove('table', id, 2), true);
	assert.deepEqual(store.rowsGet(store.nodeGet('table')).map(row => row.id), ['email', 'phone', id]);
	assert.equal(store.rowRemove('table', 'email', positionGet), true);
	const connection = store.connectionGet('link');
	assert.equal(endpointIsDangling(connection.source), true);
	assert.deepEqual(connection.source.position, { x: 148, y: 50 });
	assert.equal(store.nodeGet('table').handles.length, 0);
	assert.equal(store.selection.nodeId, 'table');
});

test('removing a handle reroutes its connections to the other side, or detaches them', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	assert.equal(store.handleSideSet('table', 'column/email', 'left', true), true);
	const left = store.nodeGet('table').handles.find(handle => handle.anchor.side === 'left');
	assert.equal(left.id, 'email-left');
	assert.equal(store.handleSideSet('table', 'column/email', 'right', false, positionGet), true);
	assert.deepEqual(store.connectionGet('link').source, { nodeId: 'table', handleId: 'email-left' });
	assert.equal(store.handleSideSet('table', 'column/email', 'left', false, positionGet), true);
	assert.deepEqual(store.connectionGet('link').source, { position: { x: 52, y: 50 } });
	assert.equal(store.nodeGet('table').handles.length, 0);
});

test('a connection attaches only to a compatible handle with room, and either end can dangle', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	assert.equal(store.handleSideSet('table', 'column/phone', 'right', true), true);
	assert.equal(store.handleAttachPolicySet('table', 'phone-right', 'single'), true);
	const id = store.connectionCreate({ nodeId: 'table', handleId: 'phone-right' }, { position: { x: 400, y: 20 } });
	assert.ok(id);
	assert.equal(store.connectionCreate({ nodeId: 'table', handleId: 'phone-right' }, { position: { x: 400, y: 90 } }), null);
	assert.match(store.message, /one connection/);
	assert.equal(store.connectionEndpointSet(id, 'target', { nodeId: 'choice', handleId: 'header-in' }), true);
	assert.equal(store.connectionEndpointSet(id, 'source', { nodeId: 'choice', handleId: 'header-in' }), false);
	assert.match(store.message, /no outgoing/);
	assert.equal(store.connectionEndpointSet(id, 'target', { nodeId: 'table', handleId: 'phone-right' }), false);
	assert.match(store.message, /same handle/);
	assert.equal(store.connectionEndpointSet(id, 'source', { position: { x: 10.4, y: 20.6 } }), true);
	assert.deepEqual(store.connectionGet(id).source, { position: { x: 10, y: 21 } });
	assert.deepEqual(store.connectionOrient({ nodeId: 'choice', handleId: 'header-in' }, { nodeId: 'table', handleId: 'email-out' }), { source: { nodeId: 'table', handleId: 'email-out' }, target: { nodeId: 'choice', handleId: 'header-in' } });
	assert.equal(store.connectionOrient({ nodeId: 'table', handleId: 'email-out' }, { nodeId: 'table', handleId: 'email-out' }), null);
	const graph = diagramNormalize(store.value, registry);
	assert.equal(graph.connections.length, 2);
});

test('a handle click rotates through its connections and ends on the list of the lines', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	store.connectionCreate({ nodeId: 'table', handleId: 'email-out' }, { position: { x: 400, y: 20 } });
	store.handleClick('table', 'email-out');
	assert.deepEqual({ ...store.selection }, { nodeId: 'table', rowId: null, fieldId: null, connectionId: 'link', propId: null });
	assert.equal(store.cardTab, 'line');
	assert.equal(store.display.view, 'detail');
	store.handleClick('table', 'email-out');
	assert.equal(store.selection.connectionId, 'connection-1');
	store.handleClick('table', 'email-out');
	assert.equal(store.selection.connectionId, null);
	assert.equal(store.cardTab, 'line');
	assert.equal(store.display.view, 'list');
	store.handleClick('table', 'email-out');
	assert.equal(store.selection.connectionId, 'link');
	// removing the line selected from the card goes back to the card's lines
	assert.equal(store.connectionRemove('link'), true);
	assert.deepEqual(store.path, [{ kind: 'node', id: 'table' }, { kind: 'lines' }]);
	store.selectConnection('connection-1');
	assert.deepEqual({ ...store.selection }, { connectionId: 'connection-1' });
	assert.equal(store.connectionRemove('connection-1'), true);
	assert.equal(store.selection, null);
});

test('connection presentation fields are validated and dash presets round-trip', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	assert.equal(store.connectionSet('link', 'label', 'places'), true);
	assert.equal(store.connectionSet('link', 'lineType', 'bezier'), true);
	assert.equal(store.connectionSet('link', 'lineType', 'curvy'), false);
	assert.equal(store.connectionSet('link', 'strokeWidth', 0), false);
	assert.equal(store.connectionSet('link', 'strokeWidth', 2.5), true);
	assert.equal(store.connectionSet('link', 'stroke', '#b45309'), true);
	assert.equal(store.connectionSet('link', 'strokeDash', 'dotted'), true);
	assert.equal(store.strokeDashGet(store.connectionGet('link')), 'dotted');
	assert.equal(store.connectionSet('link', 'strokeDash', 'solid'), true);
	assert.equal(store.strokeDashGet(store.connectionGet('link')), 'solid');
	assert.equal(store.connectionSet('link', 'markerStart', 'arrow'), true);
	assert.equal(store.connectionSet('link', 'markerEnd', 'circle'), false);
	assert.equal(store.connectionSet('link', 'isAnimated', true), true);
	const connection = diagramNormalize(store.value, registry).connections[0];
	assert.equal(connection.renderer.type, 'bezier');
	assert.equal(connection.style.strokeWidth, 2.5);
	assert.equal(connection.markerStart, 'arrow');
	assert.equal(connection.isAnimated, true);
});

test('nodes and connections are created from the registry and a removed node leaves dangling ends', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	const id = store.nodeAdd('table', { x: 30.6, y: 40 });
	assert.equal(id, 'table-1');
	assert.deepEqual(store.nodeGet(id).position, { x: 31, y: 40 });
	assert.equal(store.selection.nodeId, id);
	assert.equal(store.nodeAdd('connection', { x: 0, y: 0 }), null);
	const connectionId = store.connectionCreateDangling({ x: 10, y: 10 });
	assert.deepEqual(store.connectionGet(connectionId).target, { position: { x: 170, y: 10 } });
	assert.deepEqual({ ...store.selection }, { connectionId });
	assert.equal(store.nodeRemove('choice', positionGet), true);
	assert.equal(store.nodeGet('choice'), undefined);
	assert.deepEqual(store.connectionGet('link').target, { position: { x: 52, y: 50 } });
	assert.equal(store.selection, null);
});

test('a generic table edits its fields and keeps its rows in step', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	const id = store.nodeAdd('table', { x: 0, y: 0 });
	const fieldId = store.columnInsert(id, 1);
	assert.equal(fieldId, 'field-1');
	assert.equal(store.cardTab, 'column');
	assert.equal(store.columnLabelSet(id, fieldId, 'Unit'), true);
	assert.equal(store.columnMove(id, fieldId, 0), true);
	assert.deepEqual(store.nodeGet(id).data.fields.map(field => field.id), ['field-1', 'name', 'value']);
	assert.equal(store.fieldSet(id, 'row-1', 'field-1', 'mm'), true);
	assert.equal(store.columnRemove(id, 'field-1'), true);
	assert.equal(store.rowGet(id, 'row-1')['field-1'], undefined);
	assert.equal(store.columnInsert('table', 0), null);
	assert.equal(store.fieldSet(id, null, 'isHeaderHandleEnabled', true), true);
	assert.equal(store.handleSideSet(id, 'header', 'left', true), true);
	assert.equal(store.fieldSet(id, null, 'isHeaderHandleEnabled', false), false);
	assert.match(store.message, /unknown anchor/);
});

test('standalone cards edit rows and handles and choose a save target without writing', () => {
	const node = JSON.parse(sourceCreate()).nodes[0];
	const store = new DiagramEditStore(JSON.stringify({ version: 1, node }), 'card', undefined, dataverseEntityNodeRegistry);
	assert.equal(store.handleSideSet('table', 'column/email', 'right', false), true);
	assert.equal(store.nodeGet('table').handles.length, 0);
	assert.ok(store.rowInsert('table', 1));
	assert.equal(store.nodeAdd('table', { x: 0, y: 0 }), null);
	store.saveTargetSet('inline');
	assert.equal(store.report.saveTarget, 'inline');
	assert.equal(store.report.lang, 'yaml');
	assert.equal(store.isDirty, true);
});

test('remembered positions follow dragging and locked positions require unlocking', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	assert.equal(store.nodeMove('table', { x: 20, y: 30 }), false);
	assert.equal(store.isDirty, false);
	assert.equal(store.positionRememberSet('table', true, { x: 20, y: 30 }), true);
	assert.equal(store.nodeMove('table', { x: 50, y: 60 }), true);
	assert.deepEqual(store.nodes[0].position, { x: 50, y: 60 });
	assert.equal(store.positionLockSet('table', true, { x: 50, y: 60 }), true);
	assert.equal(store.nodeMove('table', { x: 70, y: 80 }), false);
	assert.equal(store.positionRememberSet('table', false), false);
	assert.equal(new DiagramEditStore(store.rawDraft, 'diagram', undefined, registry).nodes[0].isPositionLocked, true);
	assert.equal(store.positionLockSet('table', false), true);
	assert.equal(store.nodeMove('table', { x: 70, y: 80 }), true);
	assert.equal(store.positionRememberSet('table', false), true);
	assert.equal(store.nodes[0].position, 'auto');
});

test('camera state belongs to the document block across edit and read instances', () => {
	const owner = {};
	const config = { sourcePath: '/doc.md', blockIndex: 3, instanceId: 'edit:/doc.md:3' };
	const state = diagramViewStateGet(owner, config);
	state.view = { x: 70, y: -40, zoom: 0.65 };
	assert.equal(diagramViewStateGet(owner, { ...config, instanceId: 'read-instance' }), state);
	assert.notEqual(diagramViewStateGet(owner, { ...config, blockIndex: 4 }), state);
	assert.notEqual(diagramViewStateGet({}, config), state);
});

test('the canvas ignores movement of locked nodes and draws dangling ends as point nodes', () => {
	const draft = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	draft.positionLockSet('table', true, { x: 100, y: 200 });
	draft.connectionCreateDangling({ x: 5, y: 6 });
	const canvas = new DiagramERStore(draft.rawDraft, undefined, 620, registry);
	canvas.nodeListChange([{ type: 'position', id: 'table', position: { x: 0, y: 0 } }]);
	assert.deepEqual({ ...canvas.nodeList[0].position }, { x: 100, y: 200 });
	canvas.nodeListChange([{ type: 'dimensions', id: 'table', dimensions: { width: 410, height: 200 } }]);
	assert.equal(canvas.nodeList[0].measured.height, 200);
	const points = canvas.nodeList.filter(node => node.type === 'visualizationPoint');
	assert.equal(points.length, 2);
	assert.deepEqual({ ...points[0].position }, { x: 5, y: 6 });
	const edge = canvas.edgeList.find(item => item.id === 'connection-1');
	assert.equal(edge.source, points[0].id);
	assert.equal(edge.sourceHandle, 'end');
});

test('invalid node declarations are rejected with their reason', () => {
	const value = JSON.parse(sourceCreate());
	value.nodes[0].isPositionLocked = true;
	assert.throws(() => new DiagramEditStore(JSON.stringify(value), 'diagram', undefined, registry), /explicit position/);
	value.nodes[0].isPositionLocked = 'true';
	assert.throws(() => new DiagramEditStore(JSON.stringify(value), 'diagram', undefined, registry), /must be boolean/);
	const single = JSON.parse(sourceCreate());
	single.nodes[1].handles[0].attachPolicy = 'single';
	single.connections.push({ id: 'second', source: { position: { x: 0, y: 0 } }, target: { nodeId: 'choice', handleId: 'header-in' } });
	assert.throws(() => diagramNormalize(single, registry), /accepts one connection/);
	const header = JSON.parse(sourceCreate());
	header.nodes[0].handles.push({ id: 'title', direction: 'in', anchor: { target: 'header', side: 'left' } });
	assert.throws(() => diagramNormalize(header, registry), /unknown anchor/);
});

// ---------- the history of the draft (card-diagram-impl.md#history) ----------

test('a new store has no history, and every command through changeApply is undone and redone', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	assert.equal(store.history.isUndoAvailable, false);
	assert.equal(store.history.isRedoAvailable, false);
	assert.equal(store.undo(), false);
	const rowId = store.rowInsert('table', 0);
	assert.equal(store.handleSideSet('table', 'column/phone', 'left', true), true);
	assert.equal(store.connectionSet('link', 'lineType', 'bezier'), true);
	assert.equal(store.nodeRemove('choice', positionGet), true);
	assert.equal(store.history.length, 4);
	const rawAfter = store.rawDraft;
	assert.equal(store.undo(), true);
	assert.ok(store.nodeGet('choice'));
	assert.deepEqual(store.connectionGet('link').target, { nodeId: 'choice', handleId: 'header-in' });
	assert.equal(store.undo(), true);
	assert.equal(store.connectionGet('link').renderer, undefined);
	assert.equal(store.undo(), true);
	assert.equal(store.nodeGet('table').handles.length, 1);
	assert.equal(store.undo(), true);
	assert.equal(store.rowGet('table', rowId), undefined);
	assert.equal(store.isDirty, false);
	assert.equal(store.rawDraft, store.rawInitial);
	assert.equal(store.history.isUndoAvailable, false);
	assert.equal(store.history.isRedoAvailable, true);
	for (let index = 0; index < 4; index += 1) assert.equal(store.redo(), true);
	assert.equal(store.rawDraft, rawAfter);
	assert.equal(store.redo(), false);
	// a new change after an undo drops what could be redone
	assert.equal(store.undo(), true);
	assert.equal(store.connectionSet('link', 'isAnimated', true), true);
	assert.equal(store.history.isRedoAvailable, false);
	assert.equal(store.redo(), false);
});

test('the selection is not a step of the history, and the path is re-resolved after an undo', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	store.select('table', { rowId: 'email' });
	store.selectConnection('link');
	store.cardTabSet('line');
	store.selectionClear();
	assert.equal(store.history.isUndoAvailable, false);
	const rowId = store.rowInsert('table');
	assert.equal(store.selection.rowId, rowId);
	assert.equal(store.undo(), true);
	// the row the path led to is gone: the path goes to the list of rows
	assert.deepEqual(store.path, [{ kind: 'node', id: 'table' }, { kind: 'rows' }]);
	assert.equal(store.selection.rowId, null);
	store.select('table', { rowId: 'phone' });
	assert.equal(store.redo(), true);
	// a redo does not move the selection either
	assert.equal(store.selection.rowId, 'phone');
	assert.ok(store.rowGet('table', rowId));
});

test('the typing in a cell is one step, a cell restored with Escape leaves none, and a picked value is a step of its own', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	store.cellStart('table', 'email', 'name');
	for (const text of ['W', 'Wo', 'Wor', 'Work']) assert.equal(store.fieldSet('table', 'email', 'name', text), true);
	store.cellEnd();
	assert.equal(store.history.length, 1);
	store.cellStart('table', 'email', 'name');
	assert.equal(store.fieldSet('table', 'email', 'name', 'Work email'), true);
	store.cellEnd();
	assert.equal(store.history.length, 2);
	assert.equal(store.undo(), true);
	assert.equal(store.rowGet('table', 'email').name, 'Work');
	assert.equal(store.undo(), true);
	assert.equal(store.rowGet('table', 'email').name, 'Email');
	assert.equal(store.history.isUndoAvailable, false);
	// typed and restored: nothing to undo
	store.cellStart('table', 'phone', 'name');
	store.fieldSet('table', 'phone', 'name', 'P');
	store.fieldSet('table', 'phone', 'name', 'Ph');
	store.cellCancel();
	assert.equal(store.rowGet('table', 'phone').name, 'Phone');
	assert.equal(store.history.isUndoAvailable, false);
	// a value that was not there is removed again by Escape, and leaves no step
	store.cellStart('table', 'phone', 'description');
	store.fieldSet('table', 'phone', 'description', 'A phone');
	store.cellCancel();
	assert.equal(Object.hasOwn(store.rowGet('table', 'phone'), 'description'), false);
	assert.equal(store.history.isUndoAvailable, false);
	// a value picked from a menu: each pick is a step
	assert.equal(store.fieldSet('table', 'email', 'key', 'PK'), true);
	assert.equal(store.fieldSet('table', 'email', 'key', 'FK'), true);
	assert.equal(store.history.length, 2);
	// a typed field of the edit card groups until the path moves elsewhere; a color dragged in a
	// picker groups under the key of its picking, a color picked from a swatch is a step of its own
	assert.equal(store.connectionSet('link', 'label', 'p'), true);
	assert.equal(store.connectionSet('link', 'label', 'pl'), true);
	assert.equal(store.connectionSet('link', 'stroke', '#000000', { groupKey: 'color:pick-1' }), true);
	assert.equal(store.connectionSet('link', 'stroke', '#111111', { groupKey: 'color:pick-1' }), true);
	assert.equal(store.history.length, 4);
	store.selectConnection('link');
	assert.equal(store.connectionSet('link', 'stroke', '#2563eb'), true);
	assert.equal(store.connectionSet('link', 'stroke', '#dc2626'), true);
	assert.equal(store.history.length, 6);
	assert.equal(store.undo(), true);
	assert.equal(store.connectionGet('link').style.stroke, '#2563eb');
	assert.equal(store.undo(), true);
	assert.equal(store.connectionGet('link').style.stroke, '#111111');
	assert.equal(store.undo(), true);
	assert.equal(store.connectionGet('link').style, undefined);
	assert.equal(store.connectionGet('link').label.text, 'pl');
});

test('a refused change, a change that changes nothing, and a gesture in progress leave the history alone', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	assert.equal(store.connectionSet('link', 'lineType', 'curvy'), false);
	assert.equal(store.fieldSet('table', 'email', 'name', 'Email'), true);
	assert.equal(store.history.isUndoAvailable, false);
	assert.equal(store.rowMove('table', 'email', 1), true);
	store.interactionSet({ type: 'nodeDrag', nodeId: 'table' });
	assert.equal(store.undo(), false);
	assert.deepEqual(store.rowsGet(store.nodeGet('table')).map(row => row.id), ['phone', 'email']);
	store.interactionSet(null);
	assert.equal(store.undo(), true);
	assert.deepEqual(store.rowsGet(store.nodeGet('table')).map(row => row.id), ['email', 'phone']);
	store.historyClear();
	assert.equal(store.history.isUndoAvailable, false);
	assert.equal(store.history.isRedoAvailable, false);
});

test('an undo keeps the comments of the initial text and the canvas follows an undone position', () => {
	const store = new DiagramEditStore('# Keep this comment\n' + powerAutomateSourceDefaultCreate().raw, 'diagram', undefined, registry);
	const node = store.nodes[0];
	assert.equal(store.positionRememberSet(node.id, true, { x: 10, y: 20 }), true);
	assert.equal(store.nodeMove(node.id, { x: 300, y: 400 }), true);
	const canvas = new DiagramERStore(store.rawDraft, undefined, 620, registry);
	assert.deepEqual({ ...canvas.nodeList[0].position }, { x: 300, y: 400 });
	// a drag in progress leaves the canvas node where the pointer is; the
	// draft reloaded keeps that place while the authored position is unchanged
	canvas.nodeListChange([{ type: 'position', id: node.id, position: { x: 310, y: 410 } }]);
	canvas.sourceLoad(store.rawDraft, true);
	assert.deepEqual({ ...canvas.nodeList[0].position }, { x: 310, y: 410 });
	assert.equal(store.undo(), true);
	canvas.sourceLoad(store.rawDraft, true);
	assert.deepEqual({ ...canvas.nodeList[0].position }, { x: 10, y: 20 });
	assert.equal(canvas.positionsTemporary[node.id], undefined);
	assert.equal(store.undo(), true);
	assert.equal(store.isDirty, false);
	assert.match(store.rawDraft, /^# Keep this comment/);
});

test('a node resized is one step of the draft, undone whole; a size below its minimum is refused', () => {
	const source = JSON.stringify({ version: 1, nodes: [{ id: 'box', renderer: { type: 'scene-box' }, position: { x: 10, y: 20 }, size: { width: 300, height: 200 }, data: {} }] });
	const store = new DiagramEditStore(source, 'diagram', undefined, registry);
	assert.equal(store.nodeResize('box', { x: 15.4, y: 25, width: 400.2, height: 250 }), true);
	assert.deepEqual(store.nodes[0].position, { x: 15, y: 25 });
	assert.deepEqual(store.nodes[0].size, { width: 400, height: 250 });
	assert.equal(store.undo(), true);
	assert.deepEqual(store.nodes[0].position, { x: 10, y: 20 });
	assert.deepEqual(store.nodes[0].size, { width: 300, height: 200 });
	assert.equal(store.redo(), true);
	assert.deepEqual(store.nodes[0].size, { width: 400, height: 250 });
	assert.equal(store.nodeResize('box', { x: 0, y: 0, width: 10, height: 10 }), false);
	assert.match(store.message, /smaller than renderer minimum/);
	assert.deepEqual(store.nodes[0].size, { width: 400, height: 250 });
});

test('the create panel is opened at a place, and in the state of an action when asked to', () => {
	const store = new DiagramEditStore(JSON.stringify({ version: 1, nodes: [], connections: [] }), 'diagram', undefined, registry);
	store.createOpen({ x: 1, y: 2 });
	assert.deepEqual(store.create, { position: { x: 1, y: 2 }, actionId: undefined });
	store.createOpen({ x: 3, y: 4 }, { actionId: 'table-add' });
	assert.equal(store.create.actionId, 'table-add');
	store.createClose();
	assert.equal(store.create, null);
});

test('a graph made by a generator replaces the nodes and the lines in one step, undone whole; an invalid one is refused', () => {
	const box = (id, x) => ({ id, renderer: { type: 'scene-box' }, position: { x, y: 0 }, size: { width: 100, height: 100 }, data: {} });
	const store = new DiagramEditStore(JSON.stringify({ version: 1, nodes: [box('a', 0)], connections: [] }), 'diagram', undefined, registry);
	assert.equal(store.graphSet({ nodes: [box('a', 50), box('b', 300)], connections: [] }, { selectId: 'b' }), true);
	assert.deepEqual(store.nodes.map(node => [node.id, node.position.x]), [['a', 50], ['b', 300]]);
	assert.equal(store.selection?.nodeId, 'b');
	assert.equal(store.undo(), true);
	assert.deepEqual(store.nodes.map(node => [node.id, node.position.x]), [['a', 0]]);
	assert.equal(store.redo(), true);
	assert.equal(store.nodes.length, 2);
	// two nodes of one id: refused, the draft and the history as they were
	assert.equal(store.graphSet({ nodes: [box('a', 0), box('a', 9)], connections: [] }), false);
	assert.ok(store.message);
	assert.equal(store.nodes.length, 2);
});

test('the canvas follows a size the draft says otherwise, over what a resize left on the node', () => {
	const sourceOf = (width) => JSON.stringify({ version: 1, nodes: [{ id: 'box', renderer: { type: 'scene-box' }, position: { x: 0, y: 0 }, size: { width, height: 200 }, data: {} }] });
	const canvas = new DiagramERStore(sourceOf(300), undefined, 620, registry);
	canvas.nodeListChange([{ id: 'box', type: 'dimensions', dimensions: { width: 240, height: 200 }, setAttributes: true }]);
	assert.equal(canvas.nodeList[0].width, 240);
	canvas.sourceLoad(sourceOf(300), true);
	assert.equal(canvas.nodeList[0].width, 240, 'a draft reloaded with the same size keeps the node');
	canvas.sourceLoad(sourceOf(500), true);
	assert.equal(canvas.nodeList[0].width, undefined);
	assert.equal(canvas.nodeList[0].style.width, 500);
});

test('removing a row takes it out of rowDisplay', () => {
	const raw = JSON.stringify({ version: 1, nodes: [{ id: 't', renderer: { type: 'table' }, position: { x: 0, y: 0 }, data: { name: 'T', fields: [{ id: 'f', label: 'F' }], rows: [{ id: 'a', f: '1' }, { id: 'b', f: '2' }], rowDisplay: ['a', '...', 'b'] }, handles: [] }], connections: [] });
	const store = new DiagramEditStore(raw, 'diagram', undefined, registry);
	assert.equal(store.rowRemove('t', 'b'), true, store.message);
	assert.deepEqual(store.nodeGet('t').data.rowDisplay, ['a', '...']);
});

test('the rows a card shows and its row breaks are steps of the draft', () => {
	const raw = JSON.stringify({ version: 1, nodes: [{ id: 't', renderer: { type: 'table' }, position: { x: 0, y: 0 }, data: { name: 'T', fields: [{ id: 'f', label: 'F' }], rows: [{ id: 'a', f: '1' }, { id: 'b', f: '2' }, { id: 'c', f: '3' }] }, handles: [{ id: 'h', direction: 'out', anchor: { target: 'row/c', side: 'right' } }] }], connections: [] });
	const store = new DiagramEditStore(raw, 'diagram', undefined, registry);
	const display = () => store.nodeGet('t').data.rowDisplay;
	// a row break on a card showing all its rows starts a list
	assert.equal(store.rowBreakInsert('t', { afterRowId: 'a' }), 1);
	assert.deepEqual(display(), ['a', '...', 'b', 'c']);
	store.rowBreakTextSet('t', 1, 'two');
	store.rowBreakTextSet('t', 1, 'two more');
	assert.deepEqual(display()[1], { break: 'two more' });
	store.rowBreakTextSet('t', 1, '');
	assert.equal(display()[1], '...');
	// hide, show, move
	assert.equal(store.rowShownSet('t', 'b', false), true);
	assert.deepEqual(display(), ['a', '...', 'c']);
	assert.equal(store.rowShownSet('t', 'c', false), false, 'a row with a handle stays');
	assert.match(store.message, /handle/);
	assert.equal(store.rowShownSet('t', 'b', true, 0), true);
	assert.deepEqual(display(), ['b', 'a', '...', 'c']);
	store.rowDisplayMove('t', 3, 0);
	assert.deepEqual(display(), ['c', 'b', 'a', '...']);
	store.rowDisplayEntryRemove('t', 3);
	assert.deepEqual(display(), ['c', 'b', 'a']);
	// two row breaks side by side are refused
	assert.equal(store.rowBreakInsert('t', { afterRowId: 'a' }), 3);
	assert.equal(store.rowBreakInsert('t', { afterRowId: 'a' }), null);
	assert.match(store.message, /already there/);
	assert.equal(store.rowBreakInsert('t', { afterRowId: 'b' }), 2);
	assert.equal(store.rowBreakInsert('t'), null);
	store.rowDisplaySet('t', ['c', 'b', 'a']);
	// a row added shows; a row break after a row left out is refused
	const added = store.rowInsert('t');
	assert.ok(display().includes(added));
	store.rowShownSet('t', added, false);
	assert.equal(store.rowBreakInsert('t', { afterRowId: added }), null);
	// a wrong list is refused, the draft kept
	assert.equal(store.rowDisplaySet('t', ['nope']), false);
	assert.match(store.message, /not a row/);
	assert.deepEqual(display(), ['c', 'b', 'a']);
	// all rows again, and one undo brings the list back
	store.rowDisplaySet('t', null);
	assert.equal(display(), undefined);
	store.undo();
	assert.deepEqual(display(), ['c', 'b', 'a']);
});

test('the display of a card is set in the edit card, and a default leaves the data', () => {
	const raw = JSON.stringify({ version: 1, nodes: [{ id: 't', renderer: { type: 'table' }, position: { x: 0, y: 0 }, data: { name: 'T', fields: [{ id: 'f', label: 'F' }], rows: [{ id: 'a', f: '1' }] }, handles: [] }], connections: [] });
	const store = new DiagramEditStore(raw, 'diagram', undefined, registry);
	assert.equal(store.fieldSet('t', null, 'isCompact', true), true);
	assert.equal(store.nodeGet('t').data.isCompact, true);
	assert.equal(store.fieldSet('t', null, 'isCompact', false, true), true);
	assert.equal('isCompact' in store.nodeGet('t').data, false);
	assert.equal(store.fieldSet('t', null, 'tone', 'teal'), true);
});

test('the views of a card are steps of the draft, and what they name goes with what is removed', () => {
	const raw = JSON.stringify({ version: 1, nodes: [{ id: 't', renderer: { type: 'table' }, position: { x: 0, y: 0 }, data: { name: 'T', fields: [{ id: 'f', label: 'F' }, { id: 'g', label: 'G' }], rows: [{ id: 'a', f: '1', g: '2' }, { id: 'b', f: '3', g: '4' }], rowDisplay: ['a', '...'] }, handles: [] }], connections: [] });
	const store = new DiagramEditStore(raw, 'diagram', undefined, registry);
	const data = () => store.nodeGet('t').data;
	// the first view declared keeps the plain view the card had, with its list
	const id = store.viewAdd('t', 'row');
	assert.deepEqual(data().viewList.map((view) => [view.id, view.mode]), [['plain', 'plain'], [id, 'row']]);
	assert.deepEqual(data().viewList[0].rowDisplay, ['a', '...']);
	assert.equal(data().rowDisplay, undefined);
	assert.equal(store.cardViewGet('t').id, id, 'it is the one shown now');
	// rows shown are those of the view shown
	store.rowDisplaySet('t', ['b']);
	assert.deepEqual(data().viewList[1].rowDisplay, ['b']);
	assert.deepEqual(data().viewList[0].rowDisplay, ['a', '...']);
	store.cardViewSet('t', 'plain');
	assert.deepEqual(store.rowDisplayCurrentGet('t'), ['a', '...']);
	// parameters; another mode chooses among other rows
	store.viewSet('t', id, { fieldDisplay: ['g'] });
	assert.deepEqual(data().viewList[1].fieldDisplay, ['g']);
	store.viewSet('t', id, { mode: 'column' });
	assert.equal(data().viewList[1].mode, 'column');
	assert.equal(data().viewList[1].fieldDisplay, undefined);
	assert.equal(data().viewList[1].rowDisplay, undefined);
	store.viewSet('t', id, { valueRowId: 'b' });
	// default and switcher
	assert.equal(store.viewDefaultSet('t', id), true);
	assert.equal(data().viewDefault, id);
	assert.equal(store.viewSwitcherShownSet('t', false), true);
	assert.equal(data().isViewSwitcherHidden, true);
	// removed things leave the views valid
	assert.equal(store.rowRemove('t', 'b'), true, store.message);
	assert.equal(data().viewList[1].valueRowId, undefined);
	assert.equal(store.columnRemove('t', 'g'), true, store.message);
	// a wrong list is refused
	assert.equal(store.viewListWrite('t', [{ id: 'x', mode: 'nope' }]), false);
	assert.match(store.message, /mode must be/);
	// the last view gone: the plain view of the card, and no default naming a view gone
	assert.equal(store.viewRemove('t', id), true);
	assert.equal(data().viewDefault, undefined);
	assert.equal(store.viewRemove('t', 'plain'), true);
	assert.equal(data().viewList, undefined);
	assert.equal(store.cardViewGet('t').isImplicit, true);
});

test('a row break with rows behind it, in the editor: the list stays one list, and each change is a step', () => {
	const rows = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id, value: id }));
	const raw = JSON.stringify({ version: 1, nodes: [{ id: 't', renderer: { type: 'table' }, position: { x: 0, y: 0 }, data: { name: 'T', fields: [{ id: 'name', label: 'Name' }, { id: 'value', label: 'Value' }], rows, rowDisplay: ['a', 'b', 'c', '...', 'd'] } }] });
	const store = new DiagramEditStore(raw, 'diagram', undefined, cardDiagramNodeRegistry);
	const listOf = () => store.nodeGet('t').data.rowDisplay;
	assert.equal(store.rowBreakFoldSet('t', 3, { rowList: ['b', 'c'] }), true);
	assert.deepEqual(listOf(), ['a', { break: '', rowList: ['b', 'c'] }, 'd'], 'the rows leave the places they had');
	assert.equal(store.rowBreakFoldSet('t', 1, { isExpanded: true }), true);
	assert.deepEqual(listOf()[1], { break: '', rowList: ['b', 'c'], isExpanded: true });
	store.rowBreakTextSet('t', 1, 'two');
	assert.deepEqual(listOf()[1], { break: 'two', rowList: ['b', 'c'], isExpanded: true }, 'its words change alone');
	assert.equal(store.rowShownSet('t', 'b', true), false, 'a row behind a break is shown already');
	store.rowShownSet('t', 'b', false);
	assert.deepEqual(listOf()[1].rowList, ['c']);
	assert.equal(store.rowBreakFoldSet('t', 0, { rowList: ['d'] }), false, 'a row is not a row break');
	assert.match(store.message, /no row break/);
	store.rowBreakFoldSet('t', 1, { rowList: [] });
	assert.deepEqual(listOf(), ['a', { break: 'two' }, 'd'], 'no rows behind it: the mark alone');
	store.undo();
	assert.deepEqual(listOf()[1].rowList, ['c'], 'one step');
});

test('a value menu in a cell with no value draws nothing, as the card does when reading; its menu still names it', () => {
	const render = (props) => renderToStaticMarkup(createElement(StoreContext.Provider, { value: { componentConfig: {} } }, createElement(ValueMenu, { label: 'Key', values: ['', 'PK'], valueLabels: { '': 'None' }, onChange: () => {}, ...props })));
	assert.doesNotMatch(render({ value: '', isCell: true }), /None/);
	assert.match(render({ value: 'PK', isCell: true }), /PK/);
	assert.match(render({ value: '', isCell: false }), /None/, 'outside a cell the control says so');
});


// ---------- a draft whose structure is given (DiagramEditStore.js: scope)

// two cards saying more of their rows than their kind knows, a label carrying settings, a line
function scopedSourceCreate() {
	return JSON.stringify({ version: 1, nodes: [
		{ id: 'settings', renderer: { type: 'card-label' }, position: { x: 0, y: 0 }, isPositionLocked: true, data: { title: 'Settings', name: 'First',
			propertyList: [{ id: 'name', label: 'Name' }, { id: 'kind', label: 'Kind', isReadOnly: true }, { id: 'size', label: 'Size', placeholder: 'as its plan says: 100' }, { id: 'isOn', label: 'On', kind: 'bool' }], kind: 'Comparison', size: '', isOn: true } },
		{ id: 'source', renderer: { type: 'dataverse-table' }, position: { x: 0, y: 60 }, isPositionLocked: true, data: { name: 'Source',
			fieldExtraList: [{ id: 'compare', label: 'Compared as', kind: 'enum', values: ['', 'same', 'ignore', 'kept'], valueLabels: { same: 'same value', ignore: 'Not compared', kept: 'as written' }, valuesKey: 'compareValueList', valueLabelsKey: 'compareLabels', valueTones: { same: 'teal' }, width: '9rem' }],
			rowPropertyExtraList: [{ id: 'reason', label: 'Why', isMultiline: true }],
			columns: [{ id: 'a', name: 'A', type: 'Text', compare: 'same', compareValueList: ['', 'same', 'ignore'] }, { id: 'b', name: 'B', type: 'Text', compare: 'kept', compareLabels: { kept: 'trim' } }] },
			handles: [{ id: 'c-a', direction: 'out', anchor: { target: 'column/a', side: 'right' }, attachPolicy: 'single' }, { id: 'c-b', direction: 'out', anchor: { target: 'column/b', side: 'right' }, attachPolicy: 'single' }] },
		{ id: 'target', renderer: { type: 'table' }, position: { x: 700, y: 60 }, isPositionLocked: true, data: { name: 'Target', fields: [{ id: 'value', label: 'Value', isReadOnly: true }, { id: 'way', label: 'Way', kind: 'enum', values: ['x', 'y'] }], rows: [{ id: 'r1', value: '1', way: 'x' }] },
			handles: [{ id: 'r1', direction: 'in', anchor: { target: 'row/r1', side: 'left' } }] },
	], connections: [{ id: 'rule-a', source: { nodeId: 'source', handleId: 'c-a' }, target: { nodeId: 'target', handleId: 'r1' } }] });
}

test('a card says more of its rows through its data: further fields as columns, further properties, values and words of a row\'s own', () => {
	const store = new DiagramEditStore(scopedSourceCreate(), 'diagram', undefined, registry);
	const schema = store.schemaGet('source');
	// the fields of the kind, then the one declared; a property of a row beside those of the kind
	assert.deepEqual(schema.fieldList.map(field => field.id), ['key', 'name', 'nameLogical', 'type', 'compare']);
	assert.deepEqual(schema.fieldExtraList.map(field => [field.id, field.kind, field.width]), [['compare', 'enum', '9rem']]);
	assert.ok(schema.rowPropertyList.some(property => property.id === 'reason' && property.isMultiline));
	// a field written in the data of a generic table keeps what it is: a choice, a value only shown
	assert.deepEqual(store.schemaGet('target').fieldList.map(field => [field.id, field.kind, Boolean(field.isReadOnly)]), [['value', 'text', true], ['way', 'enum', false]]);
	assert.equal(store.fieldSet('target', 'r1', 'value', '2'), false);
	assert.equal(store.fieldSet('target', 'r1', 'way', 'y'), true);
	// the values a row can take, and the words of its own for one of them
	const compare = schema.fieldList.at(-1);
	assert.deepEqual(fieldOfRow(compare, store.rowGet('source', 'a')).values, ['', 'same', 'ignore']);
	assert.deepEqual(fieldOfRow(compare, store.rowGet('source', 'b')).values, ['', 'same', 'ignore', 'kept']);
	assert.equal(fieldOfRow(compare, store.rowGet('source', 'b')).valueLabels.kept, 'trim');
	assert.equal(fieldOfRow(compare, store.rowGet('source', 'a')).valueLabels.kept, 'as written');
	assert.equal(store.fieldSet('source', 'a', 'compare', 'ignore'), true);
	assert.equal(store.fieldSet('source', 'a', 'reason', 'not needed'), true);
	assert.equal(store.rowGet('source', 'a').reason, 'not needed');
	// a cell that only shows reads as the words of its value, in its tone; an empty choice as nothing
	const cellOf = (rowId, editor) => renderToStaticMarkup(createElement(CardCell, { editor, nodeId: 'source', rowId, field: fieldOfRow(compare, new DiagramEditStore(scopedSourceCreate(), 'diagram', undefined, registry).rowGet('source', rowId)), value: rowId === 'a' ? 'same' : 'kept' }));
	assert.match(cellOf('a'), /data-field="compare" data-cell-tone="teal">same value</);
	assert.match(cellOf('b'), />trim</);
	// a label: a node that is no card, with the properties its data declares beside the words of its kind
	assert.deepEqual(nodePropertyListGet(store.nodeGet('settings'), registry).map(property => property.id), ['title', 'name', 'kind', 'size', 'isOn']);
	assert.equal(store.fieldSet('settings', null, 'name', 'Second'), true);
	assert.equal(store.fieldSet('settings', null, 'kind', 'Other'), false);
	assert.equal(store.fieldSet('settings', null, 'isOn', false), true);
	assert.equal(store.nodeGet('settings').data.isOn, false);
	// the words of a compact card are typed too (they were refused: the editor did not know them)
	const note = new DiagramEditStore(JSON.stringify({ version: 1, nodes: [{ id: 'n', renderer: { type: 'card-note' }, data: { title: 'T', text: '' } }] }), 'diagram', undefined, registry);
	assert.equal(note.fieldSet('n', null, 'title', 'Typed'), true);
	assert.equal(note.undo(), true);
	assert.equal(note.nodeGet('n').data.title, 'T');
});

test('a draft whose structure is given: values and lines alone, what follows from a change written with it, the edit card of values', () => {
	const scope = {
		isStructureFixed: true,
		fieldIsEditable: (node, rowId, fieldId) => (node.id === 'settings' ? fieldId !== 'title' : node.id === 'source' && Boolean(rowId) && ['compare', 'reason'].includes(fieldId)),
		// a column not compared loses its line; a line drawn from one gives it the plain way
		react: (value, before) => {
			const columns = value.nodes.find(node => node.id === 'source').data.columns;
			const lineOf = (list, id) => (list ?? []).find(line => line.source.handleId === `c-${id}`);
			let isChanged = false;
			const columnBefore = id => before.nodes.find(node => node.id === 'source').data.columns.find(column => column.id === id);
			for (const column of columns) {
				const line = lineOf(value.connections, column.id);
				if (column.compare !== columnBefore(column.id).compare) {
					if (column.compare === 'ignore' && line) { value.connections = value.connections.filter(one => one !== line); isChanged = true; }
				} else if (line && !lineOf(before.connections, column.id) && column.compare !== 'same') { column.compare = 'same'; isChanged = true; }
			}
			return isChanged ? { ...value } : undefined;
		},
	};
	const store = new DiagramEditStore(scopedSourceCreate(), 'diagram', undefined, registry, scope);
	assert.equal(store.isStructureFixed, true);
	// which values: what the scope says, never one its definition only shows
	assert.equal(store.fieldIsEditable('source', 'a', 'compare'), true);
	assert.equal(store.fieldIsEditable('source', 'a', 'name'), false);
	assert.equal(store.fieldIsEditable('settings', null, 'name'), true);
	assert.equal(store.fieldIsEditable('settings', null, 'kind'), false);
	assert.equal(store.fieldIsEditable('settings', null, 'title'), false);
	assert.equal(store.fieldSet('source', 'a', 'name', 'Other'), false);
	assert.equal(store.fieldSet('target', 'r1', 'way', 'y'), false);
	// what follows from a change is written with it: one step, taken back as one
	assert.equal(store.fieldSet('source', 'a', 'compare', 'ignore'), true);
	assert.equal(store.connections.length, 0);
	assert.equal(store.undo(), true);
	assert.deepEqual([store.rowGet('source', 'a').compare, store.connections.length], ['same', 1]);
	assert.equal(store.redo(), true);
	assert.deepEqual([store.rowGet('source', 'a').compare, store.connections.length], ['ignore', 0]);
	// a line drawn: the cell follows; the source handle takes one line
	assert.ok(store.connectionCreate({ nodeId: 'source', handleId: 'c-a' }, { nodeId: 'target', handleId: 'r1' }));
	assert.equal(store.rowGet('source', 'a').compare, 'same');
	assert.equal(store.connectionCreate({ nodeId: 'source', handleId: 'c-a' }, { nodeId: 'target', handleId: 'r1' }), null);
	// the edit card: no tabs, no path; the values that may change, and those the data declared to say
	const editor = { store, change: operation => operation(), handlePositionGet: positionGet };
	store.select('settings');
	const settings = cardModelBuild(editor);
	assert.deepEqual([settings.title, settings.tabList.length, settings.segmentList.length], ['Settings', 0, 0]);
	assert.deepEqual(settings.view.sectionList[0].propertyList.map(property => [property.id, property.kind, Boolean(property.isReadOnly)]), [['name', 'text', false], ['kind', 'text', true], ['size', 'text', false], ['isOn', 'bool', false]]);
	assert.equal(settings.view.sectionList[0].propertyList[2].placeholder, 'as its plan says: 100');
	assert.equal(settings.view.sectionList[0].propertyList[0].set('Renamed'), true);
	assert.equal(store.nodeGet('settings').data.name, 'Renamed');
	// a row: its choice with the values and words of that row, and what is said of it
	store.select('source', { rowId: 'b' });
	const row = cardModelBuild(editor);
	assert.deepEqual([row.title, row.kindLabel], ['B', 'Column']);
	assert.deepEqual(row.view.sectionList[0].propertyList.map(property => property.id), ['compare', 'reason']);
	assert.equal(row.view.sectionList[0].propertyList[0].valueLabels.kept, 'trim');
	// a line: the two things it joins, and its removal; nothing of how it looks
	store.selectConnection(store.connections[0].id);
	const line = cardModelBuild(editor);
	assert.equal(line.title, 'A → 1');
	assert.deepEqual(line.view.sectionList[0].propertyList.map(property => [property.id, property.value]), [['source', 'Source / A'], ['target', 'Target / 1']]);
	assert.deepEqual(line.view.sectionList[0].actionList.map(action => action.id), ['connection-remove']);
	// a thing with nothing to change has no card
	store.select('target', { rowId: 'r1' });
	assert.equal(cardModelBuild(editor), null);
	store.select('target');
	assert.equal(cardModelBuild(editor), null);
	// without a scope the card is the whole one, as in a document
	const free = new DiagramEditStore(scopedSourceCreate(), 'diagram', undefined, registry);
	free.select('source');
	assert.ok(cardModelBuild({ store: free, change: operation => operation(), handlePositionGet: positionGet }).tabList.length > 0);
});

test('a line of a draft whose structure is given keeps data of its own, its card drawn by the host; the create panel opened for something', () => {
	const store = new DiagramEditStore(scopedSourceCreate(), 'diagram', undefined, registry, { isStructureFixed: true, fieldIsEditable: () => false });
	const id = store.connections[0].id;
	// a value of the line: kept in its data, one step, taken back as one, taken away with undefined
	assert.equal(store.connectionDataSet(id, 'rule', { compare: 'pipeline', stepList: [{ op: 'trim' }] }), true);
	assert.deepEqual(store.connectionGet(id).data.rule, { compare: 'pipeline', stepList: [{ op: 'trim' }] });
	assert.equal(store.undo(), true);
	assert.equal(store.connectionGet(id).data?.rule, undefined);
	assert.equal(store.redo(), true);
	assert.equal(store.connectionDataSet(id, 'rule', undefined), true);
	assert.equal(store.connectionGet(id).data?.rule, undefined);
	assert.equal(store.connectionDataSet('none', 'rule', 1), false);
	// the card of the line: the host's, beside it, when the host draws one; else the editor's
	store.selectConnection(id);
	const render = () => 'the host card';
	const hosted = cardModelBuild({ store, change: operation => operation(), handlePositionGet: positionGet, lineCardGet: connection => (connection.id === id ? { title: 'Rule', width: 420, render } : null) });
	assert.deepEqual([hosted.title, hosted.view.type, hosted.view.width, hosted.view.render()], ['Rule', 'host', 420, 'the host card']);
	assert.equal(cardModelBuild({ store, change: operation => operation(), handlePositionGet: positionGet, lineCardGet: () => null }).view.type, 'detail');
	// the create panel opened in the state of an action, for something: what it was opened for reaches it
	store.createOpen({ x: 10, y: 20 }, { actionId: 'pick', param: { from: { nodeId: 'source', handleId: 'c-a' } } });
	assert.deepEqual(store.create, { position: { x: 10, y: 20 }, actionId: 'pick', param: { from: { nodeId: 'source', handleId: 'c-a' } } });
});

test('a node of a draft whose structure is given: a value its host keeps in its data where the scope says so, its card drawn by the host', () => {
	const scope = { isStructureFixed: true, fieldIsEditable: () => false, nodeDataIsEditable: (node, keyPath) => node.id === 'settings' && keyPath[0] === 'rule' };
	const store = new DiagramEditStore(scopedSourceCreate(), 'diagram', undefined, registry, scope);
	// what the scene stands for, held on one of its nodes: one step, taken back as one, taken away with undefined
	assert.equal(store.nodeDataSet('settings', ['rule'], { compare: 'pipeline', stepList: [{ op: 'trim' }] }), true);
	assert.deepEqual(store.nodeGet('settings').data.rule, { compare: 'pipeline', stepList: [{ op: 'trim' }] });
	assert.equal(store.undo(), true);
	assert.equal(store.nodeGet('settings').data.rule, undefined);
	assert.equal(store.redo(), true);
	assert.equal(store.nodeDataSet('settings', ['rule'], undefined), true);
	assert.equal(store.nodeGet('settings').data.rule, undefined);
	// nothing else of a node, nor a node the scope does not name, nor one that is not there
	assert.equal(store.nodeDataSet('settings', ['title'], 'Other'), false);
	assert.equal(store.nodeDataSet('source', ['rule'], 1), false);
	assert.equal(store.nodeDataSet('none', ['rule'], 1), false);
	// a scope saying nothing of it: the data of its nodes is given
	const given = new DiagramEditStore(scopedSourceCreate(), 'diagram', undefined, registry, { isStructureFixed: true });
	assert.equal(given.nodeDataSet('settings', ['rule'], 1), false);
	// the card of the node: the host's, beside it, when the host draws one; else the values its data declares
	store.select('settings');
	const render = () => 'the host card';
	const hosted = cardModelBuild({ store, change: operation => operation(), handlePositionGet: positionGet, nodeCardGet: node => (node.id === 'settings' ? { title: 'How it is compared', kindLabel: 'Rule', width: 460, render } : null) });
	assert.deepEqual([hosted.title, hosted.kindLabel, hosted.view.type, hosted.view.width, hosted.view.render()], ['How it is compared', 'Rule', 'host', 460, 'the host card']);
	assert.equal(cardModelBuild({ store, change: operation => operation(), handlePositionGet: positionGet, nodeCardGet: () => null }), null, 'no value to change, no card of its own: none');
	// a row of a card is not the card: the editor's card of the row
	store.select('source', { rowId: 'b' });
	assert.notEqual(cardModelBuild({ store, change: operation => operation(), handlePositionGet: positionGet, nodeCardGet: () => ({ title: 'X', render }) })?.view?.type, 'host');
});

test('the box of a node scrolls only what its card holds beyond it by more than a few pixels', async () => {
	const { NODE_OVERFLOW_SCROLL_MIN, nodeOverflowIsScroll } = await import('./DiagramNodeOverflow.js');
	const box = (scrollWidth, clientWidth, scrollHeight = 48, clientHeight = 48) => ({ scrollWidth, clientWidth, scrollHeight, clientHeight });
	// the hover room of a cell reaching past its words, an outline: cut, no scrollbar
	assert.equal(nodeOverflowIsScroll(box(204, 200)), false);
	assert.equal(nodeOverflowIsScroll(box(200 + NODE_OVERFLOW_SCROLL_MIN, 200)), false);
	// what a card really holds beyond its box: scrolled, either way
	assert.equal(nodeOverflowIsScroll(box(200 + NODE_OVERFLOW_SCROLL_MIN + 1, 200)), true);
	assert.equal(nodeOverflowIsScroll(box(200, 200, 300, 48)), true);
});

test('depth: a number of a node or a line and the four moves, each one step an undo takes back; the canvas and the edit card follow', () => {
	const source = JSON.stringify({ version: 1, nodes: [
		{ id: 'block', renderer: { type: 'color-block' }, position: { x: 0, y: 0 }, size: { width: 400, height: 300 }, data: { tone: 'blue' } },
		{ id: 'a', renderer: { type: 'card-note' }, position: { x: 20, y: 20 }, data: { title: 'A' }, handles: [{ id: 'out', direction: 'out', anchor: { side: 'right' } }] },
		{ id: 'b', renderer: { type: 'card-note' }, position: { x: 300, y: 20 }, data: { title: 'B' }, handles: [{ id: 'in', direction: 'in', anchor: { side: 'left' } }] },
		{ id: 'shape', renderer: { type: 'card-note' }, position: { x: 150, y: 10 }, data: { title: 'S' } },
		{ id: 'pinned', renderer: { type: 'card-note' }, pin: 'top-right', data: { title: 'P' } },
	], connections: [{ id: 'line', source: { nodeId: 'a', handleId: 'out' }, target: { nodeId: 'b', handleId: 'in' } }] });
	const store = new DiagramEditStore(source, 'diagram', undefined, registry);
	const order = () => store.depthOrderList.map(item => item.key);
	const orderInitial = ['node:block', 'connection:line', 'node:a', 'node:b', 'node:shape'];
	// no depth written: backgrounds, lines, nodes as written; a pinned node has no place
	assert.deepEqual(order(), orderInitial);

	// a depth typed is a step; 0 takes the key away, and the draft is what it was
	assert.equal(store.depthSet({ nodeId: 'a' }, 2), true);
	assert.equal(store.nodeGet('a').depth, 2);
	assert.equal(store.depthGet({ nodeId: 'a' }), 2);
	assert.equal(order().at(-1), 'node:a');
	assert.equal(store.depthSet({ nodeId: 'a' }, 0), true);
	assert.equal('depth' in store.nodeGet('a'), false);
	assert.equal(store.isDirty, false);
	assert.equal(store.undo(), true);
	assert.equal(store.nodeGet('a').depth, 2);
	assert.equal(store.undo(), true);
	assert.deepEqual(order(), orderInitial);
	assert.equal(store.history.isUndoAvailable, false);
	// what is no number, a node pinned to the viewport: refused, nothing changed
	assert.equal(store.depthSet({ nodeId: 'a' }, Number.NaN), false);
	assert.equal(store.depthSet({ nodeId: 'pinned' }, 1), false);
	assert.match(store.message, /pinned to the viewport/);
	assert.equal(store.depthSet({ connectionId: 'none' }, 1), false);
	assert.equal(store.history.isUndoAvailable, false);

	// the shape lies on the line and on the block, not on the other notes
	const rectByKey = { 'node:block': { x: 0, y: 0, width: 400, height: 300 }, 'node:a': { x: 20, y: 20, width: 100, height: 60 }, 'node:b': { x: 300, y: 20, width: 100, height: 60 }, 'node:shape': { x: 150, y: 10, width: 100, height: 80 }, 'connection:line': { x: 120, y: 50, width: 180, height: 0 } };
	const geometry = { rectOf: key => rectByKey[key] ?? null };
	// sent backward: under the line, still over the block, the other notes still over the line
	assert.equal(store.depthMove({ nodeId: 'shape' }, 'backward', { geometry }), true);
	assert.deepEqual(order(), ['node:block', 'node:shape', 'connection:line', 'node:a', 'node:b']);
	// the canvas draws it: a z-index from the depths, lines and nodes without one as they were
	const canvas = new DiagramERStore(store.rawDraft, undefined, 620, registry);
	const zIndexOf = id => canvas.nodeList.find(node => node.id === id).zIndex;
	assert.ok(zIndexOf('block') < zIndexOf('shape') && zIndexOf('shape') < 0);
	assert.equal(zIndexOf('a'), 0);
	assert.equal(canvas.edgeList[0].zIndex, undefined);
	// one step, whatever it wrote
	assert.equal(store.undo(), true);
	assert.deepEqual(order(), orderInitial);
	assert.equal(store.isDirty, false);
	assert.equal(store.redo(), true);
	assert.deepEqual(order(), ['node:block', 'node:shape', 'connection:line', 'node:a', 'node:b']);
	// and forward again: over the line, as it was
	assert.equal(store.depthMove({ nodeId: 'shape' }, 'forward', { geometry }), true);
	assert.deepEqual(order().slice(0, 3), ['node:block', 'connection:line', 'node:shape']);
	store.undo();
	store.undo();

	// nothing to pass: refused with its reason, no step
	assert.equal(store.depthMove({ nodeId: 'shape' }, 'forward', { geometry }), false);
	assert.equal(store.message, 'Nothing lies over it.');
	assert.equal(store.depthMove({ nodeId: 'block' }, 'back'), false);
	assert.equal(store.message, 'It is behind everything already.');
	assert.equal(store.depthMove({ nodeId: 'shape' }, 'sideways'), false);
	assert.equal(store.history.isUndoAvailable, false);
	assert.equal(store.depthMoveReasonGet({ nodeId: 'shape' }, 'front'), 'It is in front of everything already.');
	assert.equal(store.depthMoveReasonGet({ nodeId: 'shape' }, 'back'), '');

	// a line to the front: over every node
	assert.equal(store.depthMove({ connectionId: 'line' }, 'front'), true);
	assert.equal(store.connectionGet('line').depth, 1);
	assert.equal(order().at(-1), 'connection:line');
	assert.equal(new DiagramERStore(store.rawDraft, undefined, 620, registry).edgeList[0].zIndex, 2);
	assert.equal(store.undo(), true);
	assert.equal('depth' in store.connectionGet('line'), false);

	// the edit card: the depth and the four moves, greyed with why when there is nothing to pass
	store.select('shape');
	const editor = { store, change: operation => operation(), handlePositionGet: positionGet };
	const depthSection = () => cardModelBuild(editor).view.sectionList.find(section => section.id === 'depth');
	assert.deepEqual(depthSection().actionList.map(action => [action.id, action.isDisabled]), [['depth-front', true], ['depth-forward', true], ['depth-backward', false], ['depth-back', false]]);
	assert.equal(depthSection().actionList[0].reason, 'It is in front of everything already.');
	assert.equal(depthSection().propertyList[0].value, 0);
	assert.equal(depthSection().propertyList[0].set(-3), true);
	assert.equal(store.nodeGet('shape').depth, -3);
	assert.equal(order()[0], 'node:shape');
	assert.equal(depthSection().actionList.find(action => action.id === 'depth-front').act(), true);
	assert.equal(order().at(-1), 'node:shape');
	// a line has the section too; a node pinned to the viewport has none
	store.selectConnection('line');
	assert.ok(cardModelBuild(editor).view.sectionList.some(section => section.id === 'depth'));

	// a draft whose structure is given takes no depth; a depth that is no number does not read
	const fixed = new DiagramEditStore(source, 'diagram', undefined, registry, { isStructureFixed: true });
	assert.equal(fixed.depthSet({ nodeId: 'a' }, 1), false);
	assert.equal(fixed.depthMove({ nodeId: 'a' }, 'front'), false);
	assert.throws(() => diagramNormalize({ version: 1, nodes: [{ id: 'a', renderer: { type: 'card-note' }, data: { title: 'A' }, depth: 'high' }] }, registry), /a\.depth must be a number/);
	assert.throws(() => diagramNormalize({ version: 1, nodes: [], connections: [{ id: 'l', source: { position: { x: 0, y: 0 } }, target: { position: { x: 9, y: 9 } }, depth: '1' }] }, registry), /l\.depth must be a number/);
});


// ---------- the handles of a node (card-diagram-impl.md#the-handles-of-a-node) ----------

function noteSourceCreate() {
	return JSON.stringify({ version: 1, nodes: [
		{ id: 'a', renderer: { type: 'card-note' }, position: { x: 0, y: 0 }, data: { title: 'A' } },
		{ id: 'b', renderer: { type: 'card-note' }, position: { x: 400, y: 0 }, data: { title: 'B' }, handles: [{ id: 'in', direction: 'in', anchor: { side: 'left' } }] },
	], connections: [] });
}

test('the handles of a node are added, moved, turned, hidden and removed, each one step undone', () => {
	const store = new DiagramEditStore(noteSourceCreate(), 'diagram', undefined, cardDiagramNodeRegistry);
	// a note written without handles takes one: on its freest side, in the middle
	assert.equal(store.handleAdd('a'), 'body-right');
	assert.deepEqual(store.nodeGet('a').handles, [{ id: 'body-right', direction: 'both', anchor: { side: 'right' } }]);
	assert.equal(store.handleAdd('a'), 'body-left');
	// moved to another side and along it, its id kept
	assert.equal(store.handleAnchorSet('a', 'body-right', { side: 'bottom', offset: 0.3 }), true);
	assert.deepEqual(store.nodeGet('a').handles[0].anchor, { side: 'bottom', offset: 0.3 });
	assert.equal(store.handleAnchorSet('a', 'body-right', { offset: 0.3 }), true, 'a place it has already: nothing to write');
	assert.equal(store.handleAnchorSet('a', 'nothing', { offset: 0.1 }), false);
	assert.equal(store.handleAdd('a', { target: 'row/x' }), null);
	assert.match(store.message, /no part "row\/x"/);
	// a line leaves it: it can no longer take lines in only
	const lineId = store.connectionCreate({ nodeId: 'a', handleId: 'body-right' }, { nodeId: 'b', handleId: 'in' });
	assert.ok(lineId);
	assert.equal(store.handleDirectionSet('a', 'body-right', 'in'), false);
	assert.match(store.message, /leaves this handle/);
	assert.equal(store.handleDirectionSet('a', 'body-right', 'out'), true);
	assert.equal(store.handleMarkerHiddenSet('a', 'body-right', true), true);
	assert.equal(store.nodeGet('a').handles[0].isMarkerHidden, true);
	// taken away: its line moves to the other handle of the body, which takes lines both ways
	assert.equal(store.handleRemove('a', 'body-right', positionGet), true);
	assert.deepEqual(store.connectionGet(lineId).source, { nodeId: 'a', handleId: 'body-left' });
	assert.deepEqual(store.nodeGet('a').handles.map(handle => handle.id), ['body-left']);
	// seven steps, each undone in turn, and done again
	for (let step = 0; step < 7; step++) assert.equal(store.undo(), true);
	assert.equal(store.isDirty, false);
	assert.equal(store.nodeGet('a').handles, undefined);
	assert.equal(store.redo(), true);
	assert.deepEqual(store.nodeGet('a').handles.map(handle => handle.id), ['body-right']);
});

test('the tab Handles lists the handles of any node, opens one, and Delete takes the one open', () => {
	const source = JSON.parse(noteSourceCreate());
	source.nodes[0].handles = [{ id: 'in', direction: 'in', anchor: { side: 'left' } }, { id: 'out', direction: 'out', anchor: { side: 'right' } }];
	source.connections = [{ id: 'ab', source: { nodeId: 'a', handleId: 'out' }, target: { nodeId: 'b', handleId: 'in' } }];
	const store = new DiagramEditStore(JSON.stringify(source), 'diagram', undefined, cardDiagramNodeRegistry);
	const editor = { store, change: operation => operation(), handlePositionGet: positionGet, navigate: path => store.pathSet(path) };
	store.pathSet([{ kind: 'node', id: 'a' }, { kind: 'handles' }]);
	assert.equal(store.display.tab, 'handle');
	assert.equal(store.display.view, 'list');
	assert.deepEqual(store.handleModeGet('a'), { handleId: null });
	assert.equal(store.handleModeGet('b'), null);
	let model = cardModelBuild(editor);
	// a note has no rows: no tab of rows, columns or cells
	assert.deepEqual(model.tabList.map(tab => tab.id), ['table', 'line', 'handle']);
	assert.equal(model.tabId, 'handle');
	assert.deepEqual(model.view.itemList.map(item => [item.name, item.badge, item.sub]), [['in', 'In', 'Left side, at 0.5'], ['out', 'Out', 'Right side, at 0.5 · 1 line']]);
	// by its place in the list, as by its id
	store.pathSet([{ kind: 'node', id: 'a' }, { kind: 'handles' }, { kind: 'handle', index: 1 }]);
	assert.deepEqual(store.path, [{ kind: 'node', id: 'a' }, { kind: 'handles' }, { kind: 'handle', id: 'out' }]);
	assert.deepEqual(store.handleModeGet('a'), { handleId: 'out' });
	model = cardModelBuild(editor);
	const propertyOf = id => model.view.sectionList[0].propertyList.find(property => property.id === id);
	assert.deepEqual(propertyOf('side').values, ['left', 'right', 'top', 'bottom']);
	assert.equal(propertyOf('side').set('top'), true);
	assert.equal(store.nodeGet('a').handles[1].anchor.side, 'top');
	assert.deepEqual(model.segmentList.map(segment => segment.name), ['a', 'Handles', 'out']);
	// Delete: its line cannot go to "in" (it leaves), so it keeps a free end
	const removal = diagramRemovalOf(store, { positionGet });
	assert.equal(removal.kind, 'handle');
	assert.deepEqual(removal.dependentList.map(item => [item.id, item.count]), [['lines-free', 1]]);
	assert.equal(removal.run(), true);
	assert.equal(endpointIsDangling(store.connectionGet('ab').source), true);
	// the handle gone, the path is its list again; a list takes nothing
	assert.deepEqual(store.path, [{ kind: 'node', id: 'a' }, { kind: 'handles' }]);
	assert.equal(diagramRemovalOf(store, { positionGet }), null);
	// a handle that is not there leads to the list
	store.pathSet([{ kind: 'node', id: 'a' }, { kind: 'handles' }, { kind: 'handle', id: 'gone' }]);
	assert.deepEqual(store.path, [{ kind: 'node', id: 'a' }, { kind: 'handles' }]);
});

test('a card with rows keeps its tabs of rows beside the tab Handles; a line by itself has none', () => {
	const store = new DiagramEditStore(sourceCreate(), 'diagram', undefined, registry);
	const editor = { store, change: operation => operation(), handlePositionGet: positionGet, navigate: path => store.pathSet(path) };
	store.select('table');
	assert.deepEqual(cardModelBuild(editor).tabList.map(tab => tab.id), ['table', 'row', 'column', 'cell', 'line', 'handle']);
	// a handle on a column of a Dataverse table: its part is named by the column
	store.pathSet([{ kind: 'node', id: 'table' }, { kind: 'handles' }, { kind: 'handle', id: 'email-out' }]);
	const part = cardModelBuild(editor).view.sectionList[0].propertyList.find(property => property.id === 'part');
	assert.equal(part.value, 'column/email');
	assert.match(part.valueLabels['column/email'], /Email/);
	store.selectConnection('link');
	assert.equal(cardModelBuild(editor).tabList.some(tab => tab.id === 'handle'), false);
});

test('a label is added empty, its words typed and emptied without losing it, and taken away whole', () => {
	const source = JSON.parse(noteSourceCreate());
	source.nodes[0].handles = [{ id: 'out', direction: 'out', anchor: { side: 'right' } }];
	source.connections = [{ id: 'ab', source: { nodeId: 'a', handleId: 'out' }, target: { nodeId: 'b', handleId: 'in' } }];
	const store = new DiagramEditStore(JSON.stringify(source), 'diagram', undefined, cardDiagramNodeRegistry);
	const editor = { store, change: operation => operation(), handlePositionGet: positionGet, navigate: path => store.pathSet(path) };
	assert.equal(store.connectionLabelIsPresent('ab'), false);
	store.selectConnection('ab');
	const lineSection = () => cardModelBuild(editor).view.sectionList.find(section => section.id === 'line');
	assert.deepEqual(lineSection().actionList.map(action => action.id), ['label-add']);
	assert.equal(lineSection().propertyList.some(property => property.id === 'label'), false);
	assert.equal(store.connectionLabelAdd('ab'), true);
	assert.deepEqual(store.connectionGet('ab').label, { text: '' });
	assert.equal(store.connectionSet('ab', 'label', 'reads'), true);
	assert.equal(store.connectionSet('ab', 'label', ''), true);
	// emptied, it is still a label
	assert.deepEqual(store.connectionGet('ab').label, { text: '' });
	assert.equal(store.connectionLabelIsPresent('ab'), true);
	assert.deepEqual(lineSection().actionList.map(action => action.id), ['label-remove']);
	assert.equal(store.connectionLabelRemove('ab'), true);
	assert.equal(store.connectionGet('ab').label, undefined);
	// every step undone: back to a line without a label, then the label again
	assert.equal(store.undo(), true);
	assert.deepEqual(store.connectionGet('ab').label, { text: '' });
	while (store.undo());
	assert.equal(store.connectionGet('ab').label, undefined);
	assert.equal(store.isDirty, false);
});

test('the position of a label is free or set; set, it is a part of the line, typed or dropped, freed in place', () => {
	const source = JSON.parse(noteSourceCreate());
	source.nodes[0].handles = [{ id: 'out', direction: 'out', anchor: { side: 'right' } }];
	source.connections = [{ id: 'ab', source: { nodeId: 'a', handleId: 'out' }, target: { nodeId: 'b', handleId: 'in' }, label: { text: 'reads', distance: 40 } }];
	const store = new DiagramEditStore(JSON.stringify(source), 'diagram', undefined, cardDiagramNodeRegistry);
	const editor = { store, change: operation => operation(), handlePositionGet: positionGet, navigate: path => store.pathSet(path), labelPartGet: () => 0.25 };
	store.selectConnection('ab');
	const propertyOf = id => cardModelBuild(editor).view.sectionList.find(section => section.id === 'line').propertyList.find(property => property.id === id);
	// free: where it stands now (a band's distance said as a part), typed words through the card
	assert.equal(propertyOf('labelPositionState').value, 'free');
	assert.equal(propertyOf('labelPosition').value, 0.25);
	assert.equal(propertyOf('label').set('then'), true);
	assert.equal(store.connectionGet('ab').label.text, 'then');
	// set where it stands: the part written, the distance dropped
	assert.equal(propertyOf('labelPositionState').set('set'), true);
	assert.deepEqual(store.connectionGet('ab').label, { text: 'then', position: 0.25, isPositionSet: true });
	// a part typed, kept between 0 and 1
	assert.equal(propertyOf('labelPosition').set(1.7), true);
	assert.equal(store.connectionGet('ab').label.position, 1);
	assert.equal(store.connectionLabelPositionSet('ab', 0.3333), true);
	assert.equal(store.connectionGet('ab').label.position, 0.333);
	assert.equal(store.connectionLabelPositionSet('ab', 'x'), false);
	// freed: it stands where it is, an arranger may place it
	assert.equal(store.connectionLabelPositionFree('ab'), true);
	assert.deepEqual(store.connectionGet('ab').label, { text: 'then', position: 0.333 });
	assert.equal(store.connectionLabelPositionIsSet('ab'), false);
	// a line without a label has no position to set
	assert.equal(store.connectionLabelRemove('ab'), true);
	assert.equal(store.connectionLabelPositionSet('ab', 0.5), false);
	assert.match(store.message, /no label/);
	while (store.undo());
	assert.equal(store.isDirty, false);
});

test('the words of a label stand level or along the line: level is written as nothing, along as orientation', () => {
	const source = JSON.parse(noteSourceCreate());
	source.nodes[0].handles = [{ id: 'out', direction: 'out', anchor: { side: 'right' } }];
	source.connections = [{ id: 'ab', source: { nodeId: 'a', handleId: 'out' }, target: { nodeId: 'b', handleId: 'in' }, label: { text: 'reads' } }];
	const store = new DiagramEditStore(JSON.stringify(source), 'diagram', undefined, cardDiagramNodeRegistry);
	const editor = { store, change: operation => operation(), handlePositionGet: positionGet, navigate: path => store.pathSet(path), labelPartGet: () => 0.5 };
	store.selectConnection('ab');
	const propertyOf = id => cardModelBuild(editor).view.sectionList.find(section => section.id === 'line').propertyList.find(property => property.id === id);
	assert.equal(propertyOf('labelOrientation').value, 'horizontal');
	assert.equal(propertyOf('labelOrientation').set('along'), true);
	assert.deepEqual(store.connectionGet('ab').label, { text: 'reads', orientation: 'along' });
	assert.equal(store.connectionLabelOrientationGet('ab'), 'along');
	// level again: nothing written, as a label was before it could be turned
	assert.equal(store.connectionLabelOrientationSet('ab', 'horizontal'), true);
	assert.deepEqual(store.connectionGet('ab').label, { text: 'reads' });
	assert.equal(store.connectionLabelOrientationSet('ab', 'sideways'), false);
	assert.match(store.message, /horizontal, along or alongForce/);
	// along always: written as it is
	assert.equal(store.connectionLabelOrientationSet('ab', 'alongForce'), true);
	assert.equal(store.connectionGet('ab').label.orientation, 'alongForce');
	assert.equal(propertyOf('labelOrientation').value, 'alongForce');
	assert.equal(store.connectionLabelRemove('ab'), true);
	assert.equal(store.connectionLabelOrientationSet('ab', 'along'), false);
	while (store.undo());
	assert.equal(store.isDirty, false);
});

// card-diagram-impl.md#a-container: a card selected or found in a stack that scrolls is brought
// into view in it, and its controls stand beside the stack, at its top
test('a stack scrolls to a card it holds, and says where its controls stand', () => {
	const noteOf = id => ({ id, renderer: { type: 'card-note' }, position: { x: 900, y: 900 }, size: { width: 200, height: 60 }, data: { title: id } });
	const source = { version: 1, nodes: [
		{ id: 's', renderer: { type: 'card-stack' }, position: { x: 100, y: 50 }, size: { width: 320, height: 120 }, data: { title: 'Stack' }, contain: { nodeIdList: ['a', 'b', 'c'] } },
		noteOf('a'), noteOf('b'), noteOf('c'), noteOf('free'),
	], connections: [] };
	const canvas = new DiagramERStore(JSON.stringify(source), undefined, 620, cardDiagramNodeRegistry);
	// its body: 120 - 40 - 10 = 70 high; three cards of 60 and two gaps of 8: 196, so 126 scrolls
	assert.equal(canvas.containPlaced.get('s').scrollMax, 126);
	assert.equal(canvas.containReveal('a'), false, 'in view already: nothing moves');
	assert.equal(canvas.containReveal('c'), true);
	assert.equal(canvas.containPlaced.get('s').scroll, 126, 'its bottom at the bottom of the body');
	assert.equal(canvas.containReveal('b'), true);
	assert.equal(canvas.containPlaced.get('s').scroll, 68, 'its top at the top of the body');
	assert.equal(canvas.containReveal('free'), false, 'a node no container holds');
	// beside the stack: from the card's left edge to 8 past the stack's right edge
	assert.deepEqual(canvas.containHeldOf('b'), { containerId: 's', besideLeft: 100 + 320 - 110 + 8 });
	assert.equal(canvas.containHeldOf('free'), null);
	// its reader sees it at its full height: as high as what it holds, nothing scrolls; then at its height again
	assert.equal(canvas.containHeightFullSet('s', true), true);
	assert.deepEqual([canvas.containPlaced.get('s').height, canvas.containPlaced.get('s').scrollMax, canvas.containPlaced.get('s').isHeightFull], [40 + 196 + 10, 0, true]);
	assert.equal(canvas.nodeList.find(node => node.id === 's').style.height, 246);
	assert.equal(canvas.containHeightFullSet('s', true), false, 'already');
	assert.equal(canvas.containHeightFullSet('free', true), false, 'no height given: nothing to see at full height');
	canvas.containHeightFullClear();
	assert.deepEqual([canvas.containPlaced.get('s').height, canvas.containPlaced.get('s').isHeightFull], [120, false]);
});

// card-diagram-impl.md#the-footer-of-a-container: added empty, its message typed, removed; kept as
// what the container holds changes
test('a container gets a footer, its message written, and loses it', () => {
	const source = { version: 1, nodes: [
		{ id: 's', renderer: { type: 'card-stack' }, position: { x: 0, y: 0 }, size: { width: 320, height: 'auto' }, data: { title: 'Stack' }, contain: { nodeIdList: [] } },
		{ id: 'a', renderer: { type: 'card-note' }, position: { x: 400, y: 0 }, data: { title: 'A' } },
	], connections: [] };
	const store = new DiagramEditStore(JSON.stringify(source), 'diagram', undefined, cardDiagramNodeRegistry);
	assert.equal(store.containFooterGet('s'), null);
	assert.equal(store.containFooterAdd('s'), true);
	assert.deepEqual(store.nodeGet('s').contain.footer, { mode: 'text' }, 'an empty footer: no words written');
	assert.deepEqual(store.containFooterGet('s'), { mode: 'text', text: '' });
	assert.equal(store.containFooterAdd('s'), false, 'it has one');
	assert.equal(store.containFooterSet('s', { mode: 'text', text: 'Due {{icon:clock}} Friday' }), true);
	assert.deepEqual(store.nodeGet('s').contain.footer, { mode: 'text', text: 'Due {{icon:clock}} Friday' });
	// what it holds changes: the footer stays
	assert.equal(store.nodeContainSet('s', 'a'), true);
	assert.deepEqual(store.nodeGet('s').contain, { nodeIdList: ['a'], footer: { mode: 'text', text: 'Due {{icon:clock}} Friday' } });
	assert.equal(store.nodeContainRelease('a', { x: 500, y: 0 }), true);
	assert.equal(store.containFooterGet('s').text, 'Due {{icon:clock}} Friday');
	// emptied, it stays; removed, it is gone
	assert.equal(store.containFooterSet('s', { mode: 'text', text: '' }), true);
	assert.deepEqual(store.nodeGet('s').contain.footer, { mode: 'text' });
	assert.equal(store.containFooterRemove('s'), true);
	assert.equal(store.nodeGet('s').contain.footer, undefined);
	assert.equal(store.containFooterRemove('s'), false);
	// only a container has one
	assert.equal(store.containFooterSet('a', { mode: 'text', text: 'x' }), false);
	assert.match(store.message, /Only a container/);
	while (store.undo());
	assert.equal(store.isDirty, false);
});

test('a card put into a stack laid out freely stands where it is put; one put into another stack has no place of its own', () => {
	const source = { version: 1, nodes: [
		{ id: 'f', renderer: { type: 'card-stack' }, position: { x: 0, y: 0 }, size: { width: 320, height: 200 }, data: { title: 'Free', direction: 'free' }, contain: { nodeIdList: [] } },
		{ id: 'g', renderer: { type: 'card-stack' }, position: { x: 0, y: 400 }, size: { width: 320, height: 'auto' }, data: { title: 'Grid', direction: 'grid' }, contain: { nodeIdList: [] } },
		{ id: 'a', renderer: { type: 'card-note' }, position: { x: 400, y: 0 }, data: { title: 'A' } },
	], connections: [] };
	const store = new DiagramEditStore(JSON.stringify(source), 'diagram', undefined, cardDiagramNodeRegistry);
	assert.equal(store.containIsFree('f'), true);
	assert.equal(store.containIsFree('g'), false);
	// put in where it was let go: its position is its place in the body
	assert.equal(store.nodeContainSet('f', 'a', null, { position: { x: 30.4, y: 12 } }), true);
	assert.deepEqual(store.nodeGet('a').position, { x: 30, y: 12 });
	// moved inside it: the same command, a step of its own; the same place again changes nothing
	assert.equal(store.nodeContainSet('f', 'a', null, { position: { x: 80, y: 40 } }), true);
	assert.deepEqual(store.nodeGet('a').position, { x: 80, y: 40 });
	const stepCount = store.history.length;
	assert.equal(store.nodeContainSet('f', 'a', null, { position: { x: 80, y: 40 } }), true);
	assert.equal(store.history.length, stepCount);
	// into a grid: the grid places it, so its place goes
	assert.equal(store.nodeContainSet('g', 'a'), true);
	assert.equal(store.nodeGet('a').position, undefined);
	assert.deepEqual(store.nodeGet('f').contain.nodeIdList, []);
	// out of it: a node of its own where it was let go
	assert.equal(store.nodeContainRelease('a', { x: 600, y: 80 }), true);
	assert.deepEqual(store.nodeGet('a').position, { x: 600, y: 80 });
	while (store.undo());
	assert.equal(store.isDirty, false);
});

test('a card put into a stack, moved among what it holds, taken out, and a stack removed leaving its cards', () => {
	const source = { version: 1, nodes: [
		{ id: 's', renderer: { type: 'card-stack' }, position: { x: 0, y: 0 }, size: { width: 320, height: 'auto' }, data: { title: 'Stack' }, contain: { nodeIdList: [] } },
		{ id: 'a', renderer: { type: 'card-note' }, position: { x: 400, y: 0 }, data: { title: 'A' } },
		{ id: 'b', renderer: { type: 'card-note' }, position: { x: 400, y: 200 }, data: { title: 'B' }, handles: [{ id: 'in', direction: 'in', anchor: { side: 'left' } }] },
	], connections: [] };
	const store = new DiagramEditStore(JSON.stringify(source), 'diagram', undefined, cardDiagramNodeRegistry);
	assert.equal(store.nodeIsContainer('s'), true);
	assert.equal(store.nodeIsContainer('a'), false);
	assert.equal(store.nodeContainSet('s', 'a'), true);
	assert.equal(store.nodeContainSet('s', 'b', 0), true);
	assert.deepEqual(store.nodeGet('s').contain.nodeIdList, ['b', 'a']);
	assert.equal(store.containerOfGet('a'), 's');
	// moved among what it holds: the same command
	assert.equal(store.nodeContainSet('s', 'b', 1), true);
	assert.deepEqual(store.nodeGet('s').contain.nodeIdList, ['a', 'b']);
	// refused: itself, a stack holding it
	assert.equal(store.nodeContainSet('s', 's'), false);
	assert.match(store.nodeContainReasonGet('a', 'b'), /holds nothing/);
	// out: a node of its own where it was let go
	assert.equal(store.nodeContainRelease('a', { x: 600.4, y: 80 }), true);
	assert.deepEqual(store.nodeGet('s').contain.nodeIdList, ['b']);
	assert.deepEqual(store.nodeGet('a').position, { x: 600, y: 80 });
	// the stack removed: what it held stays where it is drawn
	assert.equal(store.nodeRemove('s', positionGet, { boxGet: id => ({ x: 11, y: 22, width: 300, height: 60, id }) }), true);
	assert.equal(store.nodeGet('s'), undefined);
	assert.deepEqual(store.nodeGet('b').position, { x: 11, y: 22 });
	// a node it held removed leaves its list
	while (store.undo());
	assert.equal(store.nodeContainSet('s', 'a'), true);
	assert.equal(store.nodeRemove('a', positionGet), true);
	assert.deepEqual(store.nodeGet('s').contain.nodeIdList, []);
	while (store.undo());
	assert.equal(store.isDirty, false);
});
