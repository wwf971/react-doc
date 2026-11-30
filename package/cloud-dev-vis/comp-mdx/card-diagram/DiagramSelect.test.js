import assert from 'node:assert/strict';
import test from 'node:test';
import {
	alignPlanOf, arrangeReasonGet, boxSelectHitsPolyline, boxSelectHitsRect, boxSelectKeyListOf, boxSelectOf, diagramCanvasPointerOf, diagramSelectPolicyDefault,
	diagramSelectPolicyOf, distributePlanOf, selectBoxIsAllowed, selectDataCompact, selectDataNormalize, selectGestureIsAllowed, selectKeyListManyOf,
	selectKeyListToggle, selectKeyOfTarget, selectRefuseReasonGet, selectTargetOfKey,
} from './DiagramSelect.js';

test('the data of a rule of selecting: a word or a map, made regular, refused with what is wrong', () => {
	assert.deepEqual(selectDataNormalize(undefined), {});
	assert.deepEqual(selectDataNormalize('none'), { count: 'none' });
	assert.deepEqual(selectDataNormalize({ count: 3, node: 'all', line: ['box', 'click'], type: { 'color-block': 'none' } }), {
		count: 3, node: ['click', 'toggle', 'range', 'box'], line: ['click', 'box'], type: { 'color-block': [] },
	});
	// how a drag works on the canvas is no property of a diagram: said where it is set
	assert.throws(() => selectDataNormalize({ emptyDrag: 'pan' }), /select.emptyDrag is not read: .*DiagramCanvasDrag/);
	assert.throws(() => selectDataNormalize('some'), /select is one of none, one, many/);
	assert.throws(() => selectDataNormalize({ count: -1 }), /select.count is none, one, many, or a whole number/);
	assert.throws(() => selectDataNormalize({ node: ['tap'] }), /select.node: unknown gesture "tap"/);
	assert.throws(() => selectDataNormalize({ what: 1 }), /select.what is not read/);
	assert.throws(() => selectDataNormalize({ type: { ghost: 'none' } }, { typeList: ['table'] }), /unknown node type "ghost" \(this diagram knows: table\)/);
	assert.throws(() => selectDataNormalize({ box: { leftToRight: 'inside' } }), /select.box is not read: .*DiagramBoxLeftToRight/);
	// written back as short as it says
	assert.equal(selectDataCompact({ count: 'one' }), 'one');
	assert.equal(selectDataCompact({}), undefined);
	assert.deepEqual(selectDataCompact(selectDataNormalize({ count: 'many', node: ['click', 'toggle', 'range', 'box'], line: [] })), { count: 'many', node: 'all', line: 'none' });
	assert.deepEqual(selectDataCompact({ line: ['click'] }), { line: 'click' });
});

test('the rule is the default with each layer over it, the host last', () => {
	assert.equal(diagramSelectPolicyOf([]).countMax, Infinity);
	const policy = diagramSelectPolicyOf([{ count: 4, line: 'all' }, { line: 'click', type: { note: 'none' } }]);
	assert.equal(policy.countMax, 4);
	assert.equal(policy.byKind.line.box, false);
	assert.equal(policy.byKind.node.box, true);
	assert.equal(policy.byType.note.click, false);
	assert.equal(diagramSelectPolicyOf(['one']).countMax, 1);
	assert.equal(diagramSelectPolicyOf(['none']).countMax, 0);
});

test('which gesture selects what: lines by a click alone, a count of one or none, the rule of a node type', () => {
	const policy = diagramSelectPolicyDefault;
	assert.equal(selectGestureIsAllowed(policy, 'node:a', 'box'), true);
	assert.equal(selectGestureIsAllowed(policy, 'connection:l', 'click'), true);
	assert.equal(selectGestureIsAllowed(policy, 'connection:l', 'toggle'), false);
	assert.match(selectRefuseReasonGet(policy, 'connection:l', 'toggle'), /A line is selected by a click on it alone/);
	const one = diagramSelectPolicyOf(['one']);
	assert.equal(selectGestureIsAllowed(one, 'node:a', 'click'), true);
	assert.equal(selectGestureIsAllowed(one, 'node:a', 'toggle'), false);
	assert.match(selectRefuseReasonGet(one, 'node:a', 'toggle'), /One thing is selected at a time/);
	const none = diagramSelectPolicyOf(['none']);
	assert.equal(selectGestureIsAllowed(none, 'node:a', 'click'), false);
	assert.match(selectRefuseReasonGet(none, 'node:a', 'click'), /Nothing is selected in this diagram/);
	const typed = diagramSelectPolicyOf([{ type: { 'color-block': 'none' } }]);
	const typeOf = key => (key === 'node:block' ? 'color-block' : 'table');
	assert.equal(selectGestureIsAllowed(typed, 'node:block', 'click', typeOf), false);
	assert.equal(selectGestureIsAllowed(typed, 'node:a', 'box', typeOf), true);
	assert.equal(selectBoxIsAllowed(diagramSelectPolicyDefault), true);
	assert.equal(selectBoxIsAllowed(one), false);
	assert.equal(selectBoxIsAllowed(diagramSelectPolicyOf([{ node: 'click' }])), false);
});

test('a list of what is selected: toggled, many only of what may be many, at most the count', () => {
	const policy = diagramSelectPolicyDefault;
	assert.deepEqual(selectKeyListToggle(policy, ['node:a'], 'node:b'), ['node:a', 'node:b']);
	assert.deepEqual(selectKeyListToggle(policy, ['node:a', 'node:b'], 'node:a'), ['node:b']);
	// a line selected alone leaves when a card joins it
	assert.deepEqual(selectKeyListToggle(policy, ['connection:l'], 'node:b'), ['node:b']);
	assert.deepEqual(selectKeyListManyOf(policy, ['connection:l']), ['connection:l']);
	assert.deepEqual(selectKeyListManyOf(diagramSelectPolicyOf([{ count: 2 }]), ['node:a', 'node:b', 'node:c']), ['node:a', 'node:b']);
	assert.deepEqual(selectKeyListManyOf(diagramSelectPolicyOf(['one']), ['node:a', 'node:b']), ['node:b']);
	assert.deepEqual(selectKeyListManyOf(diagramSelectPolicyOf(['none']), ['node:a']), []);
	assert.deepEqual(selectTargetOfKey('connection:l'), { kind: 'line', connectionId: 'l' });
	assert.equal(selectKeyOfTarget({ nodeId: 'a', connectionId: 'l' }), 'node:a');
	assert.equal(selectKeyOfTarget({ connectionId: 'l' }), 'connection:l');
});

test('the pointer on the empty canvas is the setting of whoever edits: a drag pans, by default', () => {
	assert.deepEqual(diagramCanvasPointerOf(undefined), { drag: 'pan', boxLeftToRight: 'inside', boxRightToLeft: 'touching' });
	assert.deepEqual(diagramCanvasPointerOf({ DiagramCanvasDrag: 'box', DiagramBoxLeftToRight: 'touching', DiagramBoxRightToLeft: 'sideways' }), { drag: 'box', boxLeftToRight: 'touching', boxRightToLeft: 'touching' });
});

test('a box from left to right takes what lies inside it, from right to left what it touches', () => {
	const window = boxSelectOf({ x: 0, y: 0 }, { x: 100, y: 100 });
	const crossing = boxSelectOf({ x: 100, y: 0 }, { x: 0, y: 100 });
	assert.equal(window.mode, 'inside');
	assert.equal(crossing.mode, 'touching');
	assert.deepEqual({ x: crossing.x, y: crossing.y, width: crossing.width, height: crossing.height }, { x: 0, y: 0, width: 100, height: 100 });
	const inside = { x: 10, y: 10, width: 20, height: 20 };
	const across = { x: 90, y: 10, width: 40, height: 20 };
	const outside = { x: 200, y: 10, width: 40, height: 20 };
	assert.equal(boxSelectHitsRect(window, inside), true);
	assert.equal(boxSelectHitsRect(window, across), false);
	assert.equal(boxSelectHitsRect(crossing, across), true);
	assert.equal(boxSelectHitsRect(crossing, outside), false);
	// a line: every point inside, or a segment crossing an edge (no point of it inside)
	assert.equal(boxSelectHitsPolyline(window, [{ x: 10, y: 10 }, { x: 90, y: 90 }]), true);
	assert.equal(boxSelectHitsPolyline(window, [{ x: 10, y: 10 }, { x: 190, y: 90 }]), false);
	assert.equal(boxSelectHitsPolyline(crossing, [{ x: -50, y: 50 }, { x: 150, y: 50 }]), true);
	assert.equal(boxSelectHitsPolyline(crossing, [{ x: -50, y: 150 }, { x: 150, y: 150 }]), false);
	// the rule says what a box takes: lines only by a click, by default
	const candidateList = [{ key: 'node:a', rect: inside }, { key: 'node:b', rect: across }, { key: 'connection:l', pointList: [{ x: 10, y: 50 }, { x: 50, y: 50 }] }];
	assert.deepEqual(boxSelectKeyListOf(crossing, candidateList), ['node:a', 'node:b']);
	assert.deepEqual(boxSelectKeyListOf(window, candidateList, diagramSelectPolicyOf([{ line: 'all' }])), ['node:a', 'connection:l']);
	// which way is which mode is the setting's
	assert.equal(boxSelectOf({ x: 0, y: 0 }, { x: 10, y: 10 }, diagramCanvasPointerOf({ DiagramBoxLeftToRight: 'touching' })).mode, 'touching');
});

test('lining up and spreading: the places that change, the first and the last staying', () => {
	const boxList = [{ id: 'a', x: 0, y: 0, width: 50, height: 20 }, { id: 'b', x: 100, y: 40, width: 30, height: 40 }, { id: 'c', x: 300, y: 10, width: 50, height: 20 }];
	assert.deepEqual(alignPlanOf(boxList, 'top'), [{ id: 'b', x: 100, y: 0 }, { id: 'c', x: 300, y: 0 }]);
	assert.deepEqual(alignPlanOf(boxList, 'right'), [{ id: 'a', x: 300, y: 0 }, { id: 'b', x: 320, y: 40 }]);
	assert.deepEqual(alignPlanOf(boxList, 'center'), [{ id: 'a', x: 150, y: 0 }, { id: 'b', x: 160, y: 40 }, { id: 'c', x: 150, y: 10 }]);
	// spread across: equal gaps between them, 350 wide with 130 of boxes: two gaps of 110
	assert.deepEqual(distributePlanOf(boxList, 'horizontal'), [{ id: 'b', x: 160, y: 40 }]);
	assert.deepEqual(distributePlanOf(boxList.slice(0, 2), 'horizontal'), []);
	assert.match(arrangeReasonGet(boxList.slice(0, 2), 'distribute'), /at least 3/);
	assert.equal(arrangeReasonGet(boxList, 'align'), '');
});
