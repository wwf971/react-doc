import assert from 'node:assert/strict';
import test from 'node:test';
import { handleAnchorWrite, handleIdNew, handleListOf, handleOffsetFreeOf, handlePlaceOfPoint, handleRemovePlanOf, handleSideFreeOf } from './DiagramNodeHandle.js';

const nodeOf = handles => ({ id: 'a', handles });

test('handles are read with their defaults and written without them', () => {
	const [handle] = handleListOf(nodeOf([{ id: 'out', direction: 'out', anchor: { side: 'right' } }]));
	assert.deepEqual(handle.anchor, { target: 'body', side: 'right', offset: 0.5 });
	assert.equal(handle.attachPolicy, 'multiple');
	assert.deepEqual(handleListOf({ id: 'note' }), []);
	assert.deepEqual(handleAnchorWrite({ target: 'body', side: 'left', offset: 0.5 }), { side: 'left' });
	assert.deepEqual(handleAnchorWrite({ target: 'row/a', side: 'left', offset: 0.333333 }), { target: 'row/a', side: 'left', offset: 0.33 });
});

test('a new handle goes to the freest side, in the middle of the widest gap', () => {
	const handleList = handleListOf(nodeOf([
		{ id: 'in', direction: 'in', anchor: { side: 'left' } },
		{ id: 'out', direction: 'out', anchor: { side: 'right' } },
	]));
	assert.equal(handleOffsetFreeOf(handleList, 'body', 'top'), 0.5);
	assert.equal(handleOffsetFreeOf(handleList, 'body', 'right'), 0.25);
	assert.equal(handleOffsetFreeOf(handleListOf(nodeOf([{ id: 'a', direction: 'out', anchor: { side: 'top', offset: 0.2 } }])), 'body', 'top'), 0.6);
	assert.equal(handleSideFreeOf(handleList, 'body', ['left', 'right', 'top', 'bottom']), 'bottom');
	assert.equal(handleSideFreeOf([], 'body', ['left', 'right', 'top', 'bottom']), 'right');
	assert.equal(handleSideFreeOf([], 'row/a', ['left']), 'left');
});

test('a new id says the part and the side, and is never taken', () => {
	const handleList = handleListOf(nodeOf([{ id: 'body-right', direction: 'both', anchor: { side: 'right' } }]));
	assert.equal(handleIdNew(handleList, 'body', 'right'), 'body-right-1');
	assert.equal(handleIdNew(handleList, 'body', 'left'), 'body-left');
	assert.equal(handleIdNew(handleList, 'column/email', 'left'), 'email-left');
	assert.equal(handleIdNew(handleList, 'footer', 'bottom'), 'footer-bottom');
});

test('a point puts a handle on the nearest side the part offers, to a step', () => {
	const rect = { left: 100, top: 100, width: 200, height: 100 };
	const all = ['left', 'right', 'top', 'bottom'];
	assert.deepEqual(handlePlaceOfPoint(rect, { x: 302, y: 126 }, all), { side: 'right', offset: 0.25 });
	assert.deepEqual(handlePlaceOfPoint(rect, { x: 171, y: 96 }, all), { side: 'top', offset: 0.35 });
	assert.deepEqual(handlePlaceOfPoint(rect, { x: 171, y: 96 }, all, 0.01), { side: 'top', offset: 0.36 });
	// beyond a corner: the side nearest, at its end
	assert.deepEqual(handlePlaceOfPoint(rect, { x: 50, y: 260 }, all), { side: 'bottom', offset: 0 });
	// a part offering left and right only (a row) takes the nearer of the two wherever the point is
	assert.equal(handlePlaceOfPoint(rect, { x: 280, y: 99 }, ['left', 'right']).side, 'right');
});

test('the lines of a handle taken away go to another handle of the part that takes them, else free', () => {
	const handleList = handleListOf(nodeOf([
		{ id: 'out', direction: 'out', anchor: { side: 'right' } },
		{ id: 'in', direction: 'in', anchor: { side: 'left' } },
		{ id: 'one', direction: 'both', attachPolicy: 'single', anchor: { side: 'bottom' } },
		{ id: 'row', direction: 'both', anchor: { target: 'row/a', side: 'left' } },
	]));
	const acceptReasonOf = (connection, role, other) => (other.direction === 'both' || (role === 'source' ? other.direction === 'out' : other.direction === 'in') ? '' : 'no');
	const plan = handleRemovePlanOf(handleList, 'out', [{ connection: { id: 'x' }, role: 'source' }, { connection: { id: 'y' }, role: 'source' }], acceptReasonOf);
	// the handle taking one line takes the first; the second has nowhere on the body, and goes free
	assert.deepEqual(plan.map(item => item.handleIdTo), ['one', null]);
	assert.deepEqual(handleRemovePlanOf(handleList, 'row', [{ connection: { id: 'z' }, role: 'target' }], acceptReasonOf).map(item => item.handleIdTo), [null]);
	assert.deepEqual(handleRemovePlanOf(handleList, 'gone', [], acceptReasonOf), []);
});
