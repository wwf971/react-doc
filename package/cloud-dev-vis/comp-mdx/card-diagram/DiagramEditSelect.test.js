import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from 'yaml';
import { DiagramEditStore } from './DiagramEditStore.js';
import { pathFormat, pathParse, pathResolve } from './DiagramEditPath.js';
import { diagramRemovalManyOf, diagramRemovalOfKey } from './DiagramRemove.js';
import { selectionCardModelBuild, diagramCardModelBuild } from './DiagramEditCardModel.js';
import { treeRangeKeyListOf } from './DiagramPanelTreeData.js';
import { cardDiagramNodeRegistry } from './card-diagram-node-registry.js';

// many things selected at once (card-diagram-impl.md#selecting-many) and the rule of selecting a
// diagram writes (DiagramSelect.js), on the base series
const registry = cardDiagramNodeRegistry;
const noteOf = (id, x, y) => ({ id, renderer: { type: 'card-note' }, position: { x, y }, data: { title: id.toUpperCase(), text: '', tone: 'slate' }, handles: [{ id: 'in', direction: 'in', anchor: { target: 'body', side: 'left' } }, { id: 'out', direction: 'out', anchor: { target: 'body', side: 'right' } }] });
function storeMake(extra = {}) {
	return new DiagramEditStore(JSON.stringify({ version: 1, nodes: [noteOf('a', 0, 0), noteOf('b', 300, 40), noteOf('c', 600, 10)], connections: [{ id: 'ab', source: { nodeId: 'a', handleId: 'out' }, target: { nodeId: 'b', handleId: 'in' } }], ...extra }), 'diagram', undefined, registry);
}
const positionGet = () => ({ x: 10, y: 10, side: 'right' });

test('a selection of many is a root of the path: what is gone leaves it, one left is that one', () => {
	const store = storeMake();
	store.selectKeyListSet(['node:a', 'node:b']);
	assert.deepEqual(store.path, [{ kind: 'selection', keyList: ['node:a', 'node:b'] }]);
	assert.equal(store.display.principal, 'selection');
	assert.deepEqual(store.selection, { keyList: ['node:a', 'node:b'] });
	assert.equal(store.isSelectMany, true);
	assert.equal(store.selectManyHas('node:a'), true);
	assert.equal(store.selectManyHas('node:c'), false);
	assert.equal(pathFormat(store.path), 'selection(node:a, node:b)');
	assert.deepEqual(pathParse('selection(node:a, node:b)'), store.path);
	// what is not there is dropped; one thing left is its own path
	assert.deepEqual(pathResolve([{ kind: 'selection', keyList: ['node:a', 'node:ghost', 'node:c'] }], store).path, [{ kind: 'selection', keyList: ['node:a', 'node:c'] }]);
	assert.deepEqual(pathResolve([{ kind: 'selection', keyList: ['node:a', 'node:ghost'] }], store).path, [{ kind: 'node', id: 'a' }]);
	// one of two taken away: the other is what is selected
	store.nodeRemove('b', positionGet);
	assert.deepEqual(store.path, [{ kind: 'node', id: 'a' }]);
	// Escape steps out of a selection of many to nothing
	store.selectKeyListSet(['node:a', 'node:c']);
	store.pathUp();
	assert.equal(store.display, null);
});

test('Shift or Ctrl/⌘ + click puts in and takes out; a line is selected by a click alone', () => {
	const store = storeMake();
	store.select('a');
	assert.equal(store.selectToggle('node:b'), true);
	assert.deepEqual(store.selectKeyList, ['node:a', 'node:b']);
	assert.equal(store.selectToggle('node:a'), true);
	assert.deepEqual(store.path, [{ kind: 'node', id: 'b' }]);
	assert.equal(store.selectToggle('connection:ab'), false);
	assert.match(store.message, /A line is selected by a click on it alone/);
	assert.deepEqual(store.selectKeyList, ['node:b']);
	// a line selected alone, then a card added: the card alone
	store.selectConnection('ab');
	store.selectToggle('node:c');
	assert.deepEqual(store.selectKeyList, ['node:c']);
	// the selection is no step of the history
	assert.equal(store.history.isUndoAvailable, false);
});

test('the diagram says what is selected and how many at once; the host has the last word', () => {
	const store = storeMake({ select: { count: 2, line: 'all' } });
	assert.equal(store.selectPolicy.countMax, 2);
	store.selectKeyListSet(['node:a', 'connection:ab']);
	assert.deepEqual(store.selectKeyList, ['node:a', 'connection:ab']);
	assert.equal(store.selectToggle('node:c'), false);
	assert.match(store.message, /At most 2 things are selected at once/);
	store.selectPolicyHostSet({ line: 'click' });
	assert.equal(store.selectGestureIsAllowed('connection:ab', 'toggle'), false);
	store.selectPolicyHostSet({ count: 'kind of' });
	assert.match(store.message, /config.selectPolicy.count is none, one, many/);
	// written by the card of the diagram, as short as it says, one step undone as any
	const plain = storeMake();
	assert.equal(plain.selectDataSet({ count: 'one' }), true);
	assert.equal(parse(plain.rawDraft).select, 'one');
	assert.equal(plain.selectGestureIsAllowed('node:a', 'toggle'), false);
	plain.selectDataSet({ line: ['click', 'box'] });
	assert.deepEqual(parse(plain.rawDraft).select, { count: 'one', line: ['click', 'box'] });
	plain.selectDataSet({ count: undefined, line: undefined });
	assert.equal(parse(plain.rawDraft).select, undefined);
	plain.undo();
	assert.deepEqual(parse(plain.rawDraft).select, { count: 'one', line: ['click', 'box'] });
	// a rule the data cannot hold is refused, naming what is wrong
	assert.throws(() => storeMake({ select: { node: 'tap' } }), /select.node: unknown gesture "tap"/);
	assert.throws(() => storeMake({ select: { type: { ghost: 'none' } } }), /unknown node type "ghost"/);
	// the card of the diagram offers it
	const section = diagramCardModelBuild({ store: plain, change: fn => fn() }).view.sectionList.find(item => item.id === 'diagram-select');
	section.propertyList.find(item => item.id === 'select-count').set('none');
	assert.deepEqual(parse(plain.rawDraft).select, { count: 'none', line: ['click', 'box'] });
	assert.equal(plain.selectGestureIsAllowed('node:a', 'click'), false);
});

test('many things moved, restyled and moved in depth as one step each, undone at once', () => {
	const store = storeMake();
	assert.equal(store.nodeMoveList([{ nodeId: 'a', position: { x: 5, y: 6 } }, { nodeId: 'b', position: { x: 305.4, y: 46 } }]), true);
	assert.deepEqual(store.nodeGet('b').position, { x: 305, y: 46 });
	assert.equal(store.history.length, 1);
	store.undo();
	assert.deepEqual(store.nodeGet('a').position, { x: 0, y: 0 });
	assert.deepEqual(store.nodeGet('b').position, { x: 300, y: 40 });
	assert.equal(store.nodeStyleSetMany(['a', 'c'], 'fill', '#fde68a'), true);
	assert.equal(store.nodeGet('a').style.fill, '#fde68a');
	assert.equal(store.nodeGet('c').style.fill, '#fde68a');
	store.undo();
	assert.equal(store.nodeGet('a').style, undefined);
	const depthBefore = store.depthOrderList.map(item => item.key);
	assert.equal(store.depthMoveMany([{ nodeId: 'a' }, { nodeId: 'b' }], 'front'), true);
	const depthAfter = store.depthOrderList.map(item => item.key);
	// both over everything, their order among themselves kept
	assert.deepEqual(depthAfter.slice(-2), ['node:a', 'node:b']);
	store.depthMoveMany([{ nodeId: 'a' }, { nodeId: 'b' }], 'back');
	assert.deepEqual(store.depthOrderList.map(item => item.key).slice(0, 2), ['node:a', 'node:b']);
	store.undo();
	assert.equal(store.history.length, 1);
	store.undo();
	assert.deepEqual(store.depthOrderList.map(item => item.key), depthBefore);
});

test('Delete takes many things away as one question and one step; what depends on each is said', () => {
	const store = storeMake();
	store.selectKeyListSet(['node:a', 'node:b']);
	const removal = diagramRemovalManyOf(store, store.selectKeyList.map(key => diagramRemovalOfKey(store, key, { positionGet })));
	assert.equal(removal.kind, 'selection');
	assert.match(removal.what, /^2 things: "A", "B"$/);
	assert.ok(removal.dependentList.some(item => /1 line of "A"/.test(item.label)));
	assert.equal(removal.run(), true);
	assert.deepEqual(store.nodes.map(node => node.id), ['c']);
	// the line stays, its ends free (nothing is discarded silently)
	assert.equal(store.connections.length, 1);
	assert.equal(store.history.length, 1);
	store.undo();
	assert.deepEqual(store.nodes.map(node => node.id), ['a', 'b', 'c']);
	assert.equal(store.connectionGet('ab').source.nodeId, 'a');
});

test('the card of many: the list of them, lining up, style, depth, deleting', () => {
	const store = storeMake();
	store.selectKeyListSet(['node:a', 'node:b', 'node:c']);
	const boxOf = { a: { x: 0, y: 0, width: 100, height: 40 }, b: { x: 300, y: 40, width: 100, height: 40 }, c: { x: 600, y: 10, width: 100, height: 40 } };
	let arranged = null;
	const editor = { store, change: fn => fn(), arrangeBoxListGet: () => Object.entries(boxOf).map(([id, box]) => ({ id, ...box })), selectionArrange: (kind, how) => { arranged = `${kind}:${how}`; }, selectToggle: key => store.selectToggle(key), clearSelection: () => store.selectionClear() };
	const model = selectionCardModelBuild(editor);
	assert.equal(model.title, '3 selected');
	assert.equal(model.kindLabel, '3 nodes');
	assert.deepEqual(model.view.itemList.map(item => item.id), ['node:a', 'node:b', 'node:c']);
	assert.deepEqual(model.view.itemList[0].path, [{ kind: 'node', id: 'a' }]);
	const arrange = model.view.sectionList.find(section => section.id === 'selection-arrange');
	arrange.actionList.find(action => action.id === 'distribute-horizontal').act();
	assert.equal(arranged, 'distribute:horizontal');
	assert.ok(model.view.sectionList.some(section => section.id === 'depth'));
	// its button takes one out of the selection, nothing of the diagram goes
	model.view.remove('node:b');
	assert.deepEqual(store.selectKeyList, ['node:a', 'node:c']);
	assert.equal(store.nodes.length, 3);
});

test('a range of a tree: the items laid out between the row last clicked and this one', () => {
	const rowList = [{ type: 'item', key: 'g' }, { type: 'pager', key: 'p' }, { type: 'item', key: 'a' }, { type: 'item', key: 'b' }, { type: 'item', key: 'c' }];
	assert.deepEqual(treeRangeKeyListOf(rowList, 'a', 'c'), ['a', 'b', 'c']);
	assert.deepEqual(treeRangeKeyListOf(rowList, 'c', 'g'), ['c', 'b', 'a', 'g']);
	assert.deepEqual(treeRangeKeyListOf(rowList, 'gone', 'b'), ['b']);
	assert.deepEqual(treeRangeKeyListOf(rowList, 'a', 'gone'), []);
});
