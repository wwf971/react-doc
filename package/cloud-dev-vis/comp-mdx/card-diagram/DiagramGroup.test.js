import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from 'yaml';
import { DiagramEditStore } from './DiagramEditStore.js';
import { diagramNormalize, diagramPlacesGet } from './DiagramERData.js';
import { diagramRemovalOf } from './DiagramRemove.js';
import { nodeResizeAxisListOf } from './DiagramNodeResize.js';
import { cardDiagramNodeRegistry } from './card-diagram-node-registry.js';
import { SwitchSceneEditStore } from '../card-diagram-switch/SwitchSceneEditStore.js';
import { SwitchSceneEditSession } from '../card-diagram-switch/SwitchSceneEditFeature.js';
import { switchRegistryBuild } from '../card-diagram-switch/SwitchNodeKinds.jsx';

// groups (card-diagram-impl.md#groups): things held together by membership, each keeping its place
const registry = cardDiagramNodeRegistry;
const noteOf = (id, x, y, extra = {}) => ({ id, renderer: { type: 'card-note' }, position: { x, y }, size: { width: 100, height: 40 }, data: { title: id.toUpperCase(), tone: 'slate' }, handles: [{ id: 'in', direction: 'in', anchor: { side: 'left' } }, { id: 'out', direction: 'out', anchor: { side: 'right' } }], ...extra });
const diagramOf = (nodes, connections = []) => ({ version: 1, nodes, connections });
const storeOf = (nodes, connections = [], registryGiven = registry) => new DiagramEditStore(JSON.stringify(diagramOf(nodes, connections)), 'diagram', undefined, registryGiven);
const positionGet = () => ({ x: 0, y: 0, side: 'right' });

test('a group around what it holds has its box from theirs, groups in groups too; one of its own keeps its own', () => {
	const graph = diagramNormalize(diagramOf([
		noteOf('a', 0, 0), noteOf('b', 200, 100), noteOf('c', 500, 300),
		{ id: 'inner', renderer: { type: 'group' }, group: { nodeIdList: ['a', 'b'] } },
		{ id: 'outer', renderer: { type: 'group' }, group: { nodeIdList: ['inner', 'c'], padding: 10 } },
		{ id: 'framed', renderer: { type: 'group' }, position: { x: 1000, y: 1000 }, size: { width: 50, height: 50 }, group: { nodeIdList: [] } },
	]), registry);
	const { positions, sizeById } = diagramPlacesGet(graph.nodes, graph.layout, {});
	assert.deepEqual(positions.get('inner'), { x: 0, y: 0 });
	assert.deepEqual(sizeById.get('inner'), { width: 300, height: 140 });
	assert.deepEqual(positions.get('outer'), { x: -10, y: -10 });
	assert.deepEqual(sizeById.get('outer'), { width: 620, height: 360 });
	// a box of its own: where it is written, what it holds wherever it stands
	assert.deepEqual(positions.get('framed'), { x: 1000, y: 1000 });
	// nothing to resize around what it holds; a box of its own both ways
	assert.deepEqual(nodeResizeAxisListOf(graph.nodes.find(node => node.id === 'inner'), registry.kindByType.group.contract), []);
	assert.deepEqual(nodeResizeAxisListOf(graph.nodes.find(node => node.id === 'framed'), registry.kindByType.group.contract), ['width', 'height']);
});

test('what groups hold is checked: one group each, no circle, nothing empty around nothing', () => {
	const groupOf = (id, nodeIdList, extra = {}) => ({ id, renderer: { type: 'group' }, group: { nodeIdList }, ...extra });
	assert.throws(() => diagramNormalize(diagramOf([noteOf('a', 0, 0), groupOf('g', ['a']), groupOf('h', ['a'])]), registry), /a is in two groups: g and h/);
	assert.throws(() => diagramNormalize(diagramOf([noteOf('a', 0, 0), groupOf('g', ['h', 'a']), groupOf('h', ['g'])]), registry), /groups hold each other in a circle/);
	assert.throws(() => diagramNormalize(diagramOf([groupOf('g', [])]), registry), /holds at least one node/);
	assert.throws(() => diagramNormalize(diagramOf([groupOf('g', ['ghost'])]), registry), /g.group names ghost, which is not a node on the canvas/);
	assert.throws(() => diagramNormalize(diagramOf([noteOf('a', 0, 0, { group: { nodeIdList: [] } })]), registry), /only a group holds other nodes as a group/);
	assert.throws(() => diagramNormalize(diagramOf([noteOf('a', 0, 0), groupOf('g', ['a']), { id: 's', renderer: { type: 'card-stack' }, size: { width: 300, height: 'auto' }, data: {}, contain: { nodeIdList: ['g'] } }]), registry), /a group stands where what it holds stands/);
	assert.throws(() => diagramNormalize(diagramOf([noteOf('a', 0, 0), groupOf('g', ['a', 'b']), { id: 'b', renderer: { type: 'color-block' }, data: {}, around: { nodeIdList: ['g'] } }]), registry), /its box is derived from itself/);
});

test('grouping: one step, the new group selected and drawn under what it holds; groups in groups go up', () => {
	const store = storeOf([noteOf('a', 0, 0), noteOf('b', 200, 0), noteOf('c', 400, 0)]);
	const groupId = store.groupCreate(['b', 'a']);
	assert.equal(groupId, 'group-1');
	assert.deepEqual(store.nodes.map(node => node.id), ['group-1', 'a', 'b', 'c']);
	assert.deepEqual(store.nodeGet('group-1').group.nodeIdList, ['a', 'b']);
	assert.deepEqual(store.path, [{ kind: 'node', id: 'group-1' }]);
	assert.deepEqual([...store.selectMoveIdSet], ['group-1', 'a', 'b']);
	// a group of a thing in a group goes into that group; the thing leaves it
	const innerId = store.groupCreate(['a']);
	assert.equal(store.groupOfGet(innerId), 'group-1');
	assert.deepEqual(store.nodeGet('group-1').group.nodeIdList, ['b', innerId]);
	assert.deepEqual(store.groupAncestorIdListGet('a'), [innerId, 'group-1']);
	// a group and something in it, grouped: the thing goes with its group
	const topId = store.groupCreate(['group-1', 'a', 'c']);
	assert.deepEqual(store.nodeGet(topId).group.nodeIdList, ['group-1', 'c']);
	assert.deepEqual(store.selectKeyListGroupCollapse(['node:group-1', 'node:a', 'node:c']), ['node:group-1', 'node:c']);
	assert.equal(store.history.length, 3);
	store.undo();
	assert.equal(store.nodeGet(topId), undefined);
});

test('ungrouping, taking out, removing: what a group held stays where it was; Delete takes all of it, asked first', () => {
	const store = storeOf([noteOf('a', 0, 0), noteOf('b', 200, 0), noteOf('c', 400, 0)], [{ id: 'l', source: { nodeId: 'a', handleId: 'out' }, target: { nodeId: 'c', handleId: 'in' } }]);
	const inner = store.groupCreate(['a', 'b']);
	const outer = store.groupCreate([inner, 'c']);
	// ungrouped: what it held goes into the group it was in, and is selected
	assert.deepEqual(store.groupUngroup(inner), ['a', 'b']);
	assert.deepEqual(store.nodeGet(outer).group.nodeIdList, ['a', 'b', 'c']);
	assert.deepEqual(store.selectKeyList, ['node:a', 'node:b']);
	// taken out: it stands alone; a group around what it holds left with nothing goes
	store.groupLeave('a');
	store.groupLeave('b');
	assert.deepEqual(store.nodeGet(outer).group.nodeIdList, ['c']);
	store.nodeRemove('c', positionGet);
	assert.equal(store.nodeGet(outer), undefined);
	// Delete on a group: everything in it, said first, one step
	const again = store.groupCreate(['a', 'b']);
	store.select(again);
	const removal = diagramRemovalOf(store, { positionGet });
	assert.equal(removal.kind, 'group');
	assert.match(removal.dependentList.map(item => `${item.label} ${item.effect}`).join(' | '), /2 things in it go with it/);
	const length = store.history.length;
	assert.equal(removal.run(), true);
	assert.deepEqual(store.nodes.map(node => node.id), []);
	assert.equal(store.history.length, length + 1);
	store.undo();
	assert.deepEqual(store.nodes.map(node => node.id), [again, 'a', 'b']);
	// a group taken away alone (by a command, not Delete) leaves what it held, as Ungroup does
	store.nodeRemove(again, positionGet);
	assert.deepEqual(store.nodes.map(node => node.id), ['a', 'b']);
});

test('a group takes a box of its own where it is drawn, and back around what it holds', () => {
	const store = storeOf([noteOf('a', 0, 0), noteOf('b', 200, 0)]);
	const groupId = store.groupCreate(['a', 'b']);
	assert.equal(store.nodeSizeModeSet(groupId, 'box', { x: -12.4, y: -8, width: 330.2, height: 64 }), true);
	assert.deepEqual(store.nodeGet(groupId).size, { width: 330, height: 64 });
	assert.deepEqual(store.nodeGet(groupId).position, { x: -12, y: -8 });
	// a box of its own is moved and resized as any node; what it holds stays as it is
	store.nodeResize(groupId, { x: -12, y: -8, width: 120, height: 40, isMoved: false, axisList: ['width', 'height'] });
	assert.deepEqual(store.nodeGet('a').position, { x: 0, y: 0 });
	assert.equal(store.nodeSizeModeSet(groupId, 'fit'), true);
	assert.equal(store.nodeGet(groupId).size, undefined);
	assert.equal(store.nodeGet(groupId).position, undefined);
	assert.deepEqual(parse(store.rawDraft).nodes[0], { id: groupId, renderer: { type: 'group' }, data: {}, group: { nodeIdList: ['a', 'b'] } });
});

test('a group made a scene of its own: at a path given, its place here a link to it', () => {
	const switchRegistry = switchRegistryBuild(cardDiagramNodeRegistry);
	const source = `version: 1
sceneList:
  - path: /a
    label: A
    diagram:
      nodes: []
`;
	const sceneEdit = new SwitchSceneEditStore(source);
	const store = new DiagramEditStore(JSON.stringify(diagramOf([noteOf('x', 0, 0), noteOf('y', 200, 0), noteOf('z', 600, 0)], [
		{ id: 'xy', source: { nodeId: 'x', handleId: 'out' }, target: { nodeId: 'y', handleId: 'in' } },
		{ id: 'yz', source: { nodeId: 'y', handleId: 'out' }, target: { nodeId: 'z', handleId: 'in' } },
	])), 'diagram', undefined, switchRegistry);
	const groupId = store.groupCreate(['x', 'y'], { name: 'Orders' });
	const session = new SwitchSceneEditSession({ store, sceneEdit });
	const editor = { store, isLocked: false, change: fn => fn(), select: id => store.select(id), canvas: { current: { centerGet: () => ({ x: 0, y: 0 }) } }, nodePositionGet: () => ({ x: 0, y: 0 }), nodeSizeGet: () => ({ width: 300, height: 40 }), handlePositionGet: positionGet };
	session.editorAttach(() => editor);
	// its path: a name below the scene edited, refused where a scene is
	const pathState = session.sceneFromGroupPathState(groupId);
	assert.equal(pathState.queryInitial, '/a/orders');
	assert.throws(() => pathState.choose({ text: '/a' }), /\/a is a scene already/);
	const keepState = pathState.choose({ text: 'orders' });
	assert.deepEqual(keepState.search('').entryList.map(entry => entry.id), ['link', 'embed', 'keep', 'out']);
	assert.match(keepState.search('').entryList[0].description, /1 line running out of it keeps a free end/);
	keepState.choose({ id: 'link' });
	// the scene: what the group held and the lines between them
	const written = parse(sceneEdit.sourceBase);
	const scene = written.sceneList.find(item => item.path === '/a/orders');
	assert.equal(scene.label, 'Orders');
	assert.deepEqual(scene.diagram.nodes.map(node => node.id), ['x', 'y']);
	assert.deepEqual(scene.diagram.connections.map(connection => connection.id), ['xy']);
	// here: the group gone, a link to it where it stood
	assert.equal(store.nodeGet(groupId), undefined);
	assert.equal(store.nodeGet('x'), undefined);
	const link = store.nodes.find(node => node.renderer.type === 'scene-link');
	assert.equal(link.link, '/a/orders');
	assert.ok(store.connectionGet('yz').source.position, 'the line running out keeps a free end');
	assert.equal(store.connectionGet('xy'), undefined, 'the line inside it went with it');
	// the canvas changed as one step of its history
	store.undo();
	assert.ok(store.nodeGet(groupId) && store.connectionGet('xy'));
});
