import assert from 'node:assert/strict';
import test from 'node:test';
import { createActionIsForTarget, createActionListForTarget, createTargetKindOf } from './DiagramCreateTarget.js';

// the entries a host gives the create panel are offered only for what they act on
test('an entry of the host is offered for the canvas unless it says what else it is for', () => {
	const box = { id: 'box', label: 'Box' };
	const download = { id: 'download', label: 'Download', targetKindList: ['node'] };
	const both = { id: 'note', label: 'Note', targetKindList: ['canvas', 'node', 'selection'] };
	const list = [box, download, both];
	assert.equal(createTargetKindOf(undefined), 'canvas');
	assert.equal(createTargetKindOf({ kind: 'line', connectionId: 'c' }), 'line');
	// a double-click on the empty canvas (no target), or a right-click there
	assert.deepEqual(createActionListForTarget(list, undefined).map(action => action.id), ['box', 'note']);
	assert.deepEqual(createActionListForTarget(list, { kind: 'canvas', position: { x: 0, y: 0 } }).map(action => action.id), ['box', 'note']);
	// a right-click on a card: never what makes a thing at a place
	assert.deepEqual(createActionListForTarget(list, { kind: 'node', nodeId: 'n' }).map(action => action.id), ['download', 'note']);
	assert.deepEqual(createActionListForTarget(list, { kind: 'line', connectionId: 'c' }).map(action => action.id), []);
	assert.deepEqual(createActionListForTarget(list, { kind: 'selection' }).map(action => action.id), ['note']);
	assert.equal(createActionIsForTarget({ targetKindList: 'node' }, { kind: 'node' }), false);
	assert.deepEqual(createActionListForTarget(undefined, undefined), []);
});
