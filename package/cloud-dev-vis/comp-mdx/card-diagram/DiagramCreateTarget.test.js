import assert from 'node:assert/strict';
import test from 'node:test';
import { createActionIsForTarget, createActionListForTarget, createActionListMadeFor, createTargetKindOf } from './DiagramCreateTarget.js';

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

test('an entry narrowed to the things it acts on; the entries made for a right-click', () => {
	const stepMove = { id: 'step-move', label: 'Earlier', targetKindList: ['node'], targetIs: (target, editor) => String(target.nodeId).startsWith('step:') && editor?.isStepped !== false };
	const remove = { id: 'remove', label: 'Remove the rule', targetKindList: ['canvas'] };
	const box = { id: 'box', label: 'Box' };
	const pick = { id: 'pick', label: 'Pick', targetKindList: ['canvas'], isHidden: true };
	const list = [stepMove, remove, box, pick];
	// a step right-clicked: its entry; another card: none
	assert.deepEqual(createActionListForTarget(list, { kind: 'node', nodeId: 'step:0' }).map(action => action.id), ['step-move']);
	assert.deepEqual(createActionListForTarget(list, { kind: 'node', nodeId: 'column' }).map(action => action.id), []);
	assert.equal(createActionIsForTarget(stepMove, { kind: 'canvas' }), false);
	// what it acts on may depend on the draft: the editor asking is given
	assert.deepEqual(createActionListForTarget(list, { kind: 'node', nodeId: 'step:0' }, { isStepped: false }), []);
	// the empty canvas: every entry for it is listed, but only those naming it are made for a right-click there
	assert.deepEqual(createActionListForTarget(list, { kind: 'canvas' }).map(action => action.id), ['remove', 'box', 'pick']);
	assert.deepEqual(createActionListMadeFor(list, { kind: 'canvas' }).map(action => action.id), ['remove']);
	assert.deepEqual(createActionListMadeFor(list, { kind: 'node', nodeId: 'step:1' }).map(action => action.id), ['step-move']);
	assert.deepEqual(createActionListMadeFor(list, { kind: 'node', nodeId: 'column' }), []);
	assert.deepEqual(createActionListMadeFor([box], undefined), [], 'a double-click entry opens no panel of a right-click');
	assert.deepEqual(createActionListMadeFor(undefined, { kind: 'canvas' }), []);
	// an entry that cannot be done there now: greyed out with why, never hidden; nothing done when started
	const later = { id: 'later', label: 'Later', targetKindList: ['node'], reasonGet: (target) => (target.nodeId === 'step:9' ? 'It is the last step already.' : ''), start: () => 'moved' };
	const [greyed] = createActionListForTarget([later], { kind: 'node', nodeId: 'step:9' });
	assert.deepEqual([greyed.isDisabled, greyed.reason, greyed.start()], [true, 'It is the last step already.', undefined]);
	const [open] = createActionListForTarget([later], { kind: 'node', nodeId: 'step:1' });
	assert.deepEqual([Boolean(open.isDisabled), open.start()], [false, 'moved']);
});
