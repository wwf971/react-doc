import assert from 'node:assert/strict';
import test from 'node:test';
import { parse } from 'yaml';
import { DiagramEditStore } from './DiagramEditStore.js';
import { GROUP_FRAME_PADDING, diagramNormalize, diagramPlacesGet } from './DiagramERData.js';
import { diagramRemovalOf } from './DiagramRemove.js';
import { nodeResizeAxisListOf } from './DiagramNodeResize.js';
import { cardDiagramNodeRegistry } from './card-diagram-node-registry.js';
import { nodeRegistryBuild } from './node-registry.js';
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
	assert.throws(() => diagramNormalize(diagramOf([noteOf('a', 0, 0), groupOf('g', ['a']), { id: 's', renderer: { type: 'card-stack' }, size: { width: 300, height: 'auto' }, data: {}, contain: { nodeIdList: ['g'] } }]), registry), /a group stands only in a container laying out freely/);
	assert.throws(() => diagramNormalize(diagramOf([noteOf('a', 0, 0), groupOf('g', ['a']), { id: 's', renderer: { type: 'card-stack' }, size: { width: 300, height: 'auto' }, data: { direction: 'free' }, contain: { nodeIdList: ['a'] } }]), registry), /a is held twice: by the container s and the group g/);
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

// holding things (card-diagram-impl.md#holding-things): containers and groups as one tree
const stackOf = (id, nodeIdList, extra = {}) => ({ id, renderer: { type: 'card-stack' }, position: { x: 0, y: 0 }, size: { width: 400, height: 300 }, data: { direction: 'free', ...(extra.data ?? {}) }, contain: { nodeIdList }, handles: [], ...extra, ...(extra.data ? { data: { direction: 'free', ...extra.data } } : {}) });
const geometryOf = (boxById) => ({ boxGet: id => boxById[id] ?? null, placedGet: () => null });

test('a group in a container laying out freely: what it holds lies in the body, the group around it; its frame shown or not', () => {
	const graph = diagramNormalize(diagramOf([
		stackOf('s', ['g', 'c'], { position: { x: 100, y: 100 } }),
		{ id: 'g', renderer: { type: 'group' }, group: { nodeIdList: ['a', 'b'], isFrameShown: true } },
		noteOf('a', 10, 20), noteOf('b', 200, 20), noteOf('c', 10, 150),
	]), registry);
	assert.equal(graph.nodes.find(node => node.id === 'g').group.isFrameShown, true);
	const { positions, sizeById } = diagramPlacesGet(graph.nodes, graph.layout, {});
	const inset = registry.kindByType['card-stack'].contract.containLayoutOf({ direction: 'free' }).inset;
	const top = typeof inset === 'number' ? inset : inset.top;
	const left = typeof inset === 'number' ? inset : inset.left;
	assert.deepEqual(positions.get('a'), { x: 100 + left + 10, y: 100 + top + 20 }, 'a member of the group lies in the body of the container');
	// its frame shown, it keeps room around what it holds (GROUP_FRAME_PADDING: its name stands at its top)
	const pad = GROUP_FRAME_PADDING;
	assert.deepEqual(positions.get('g'), { x: positions.get('a').x - pad.left, y: positions.get('a').y - pad.top }, 'the group is drawn around what it holds');
	assert.equal(sizeById.get('g').width, 290 + pad.left + pad.right);
	assert.throws(() => diagramNormalize(diagramOf([{ id: 'g', renderer: { type: 'group' }, group: { nodeIdList: ['a'], isFrameShown: 'yes' } }, noteOf('a', 0, 0)]), registry), /isFrameShown must be true or false/);
});

test('things side by side go under a new group or container, or into one beside them; things held elsewhere do not', () => {
	const store = storeOf([noteOf('a', 0, 0), noteOf('b', 200, 0), noteOf('c', 400, 0), noteOf('d', 600, 0)]);
	assert.deepEqual(store.holdKindList.map(kind => kind.type), ['group', 'card-stack'], 'a group, and a container whose kind says how one is made of things');
	const groupId = store.holdNew(['a', 'b'], { type: 'group' });
	assert.deepEqual(store.nodeGet(groupId).group.nodeIdList, ['a', 'b']);
	assert.match(store.holdReasonGet(['a', 'c'], { type: 'group' }), /not side by side/, 'one in a group, one on the canvas');
	assert.equal(store.holdReasonGet([groupId, 'a'], { type: 'group' }), '', 'a group chosen with what it holds: what it holds goes with it');
	// a container around two things on the canvas, laying them out where they were
	const boxById = { c: { x: 400, y: 0, width: 100, height: 40 }, d: { x: 600, y: 0, width: 100, height: 40 } };
	const stackId = store.holdNew(['c', 'd'], { type: 'card-stack', geometry: geometryOf(boxById) });
	const stack = store.nodeGet(stackId);
	assert.deepEqual(stack.contain.nodeIdList, ['c', 'd']);
	assert.equal(stack.data.direction, 'free');
	assert.deepEqual(store.nodeGet('c').position, { x: 0, y: 0 });
	assert.deepEqual(store.nodeGet('d').position, { x: 200, y: 0 }, 'each where it was, in its body');
	// the group goes into the container beside it: a group in a container laying out freely
	assert.deepEqual(store.holdSiblingIdListGet([groupId], { isGroup: false }), [stackId]);
	// what it holds lies in the body as it lay, under what the body holds (its content 60 high, a gap of 8)
	const intoGeometry = { boxGet: geometryOf({ [groupId]: { x: 0, y: 0, width: 300, height: 40 }, a: { x: 0, y: 0, width: 100, height: 40 }, b: { x: 200, y: 0, width: 100, height: 40 } }).boxGet, placedGet: () => ({ contentHeight: 60, gap: 8 }) };
	assert.equal(store.holdPut([groupId], stackId, { geometry: intoGeometry }), true);
	assert.deepEqual([store.nodeGet('a').position, store.nodeGet('b').position], [{ x: 0, y: 68 }, { x: 200, y: 68 }], 'what the group holds is moved with it');
	assert.equal(store.nodeGet(groupId).position, undefined, 'a group around what it holds has no place of its own');
	assert.equal(store.holdParentGet(groupId), stackId);
	assert.equal(store.holdSpaceGet('a'), stackId, 'what the group holds lies in the body of the container');
	assert.deepEqual(store.nodeGet(stackId).contain.nodeIdList, ['c', 'd', groupId]);
	// a new group of two things in the container stands in the container
	const innerId = store.holdNew(['c', 'd'], { type: 'group' });
	assert.equal(store.holdParentGet(innerId), stackId);
	assert.deepEqual(store.nodeGet(stackId).contain.nodeIdList, [innerId, groupId]);
	// a thing taken out of a group in a container stays in the container
	assert.equal(store.groupLeave('c'), true);
	assert.deepEqual(store.nodeGet(stackId).contain.nodeIdList, [innerId, groupId, 'c']);
	// the group let go of: what it held takes its place in the container
	store.groupUngroup(innerId);
	assert.deepEqual(store.nodeGet(stackId).contain.nodeIdList, ['d', groupId, 'c']);
	assert.equal(store.nodeGet(innerId), undefined);
	// its frame shown, then hidden again
	assert.equal(store.groupFrameSet(groupId, true), true);
	assert.equal(store.nodeGet(groupId).group.isFrameShown, true);
	store.groupFrameSet(groupId, false);
	assert.equal(store.nodeGet(groupId).group.isFrameShown, undefined);
});

test('a container arranging what it holds takes no group; one held by a group is put into a container leaving it', () => {
	const store = storeOf([{ ...stackOf('s', ['a']), data: { direction: 'column' } }, noteOf('a', 0, 0), noteOf('b', 0, 0), noteOf('x', 300, 0)]);
	assert.match(store.holdReasonGet(['a'], { type: 'group' }), /a group stands only in a container laying out freely/i);
	const groupId = store.holdNew(['b', 'x'], { type: 'group' });
	assert.equal(store.nodeContainSet('s', 'b'), true);
	assert.equal(store.holdParentGet('b'), 's');
	assert.deepEqual(store.nodeGet(groupId).group.nodeIdList, ['x'], 'held by one at most: out of its group');
	assert.match(store.nodeContainReasonGet('s', groupId), /a group stands only in a container laying out freely/i);
});

test('a container kind refuses what it does not take, and is not offered for it', () => {
	const stackKind = registry.kindByType['card-stack'];
	// a stack that takes no group and no container (contract.containReasonOf)
	const pickyKind = { ...stackKind, type: 'picky-stack', contract: { ...stackKind.contract, holdNew: null, containReasonOf: ({ isGroup, isContainer }) => (isGroup || isContainer ? 'It holds cards alone.' : '') } };
	const registryPicky = nodeRegistryBuild({ id: 'picky', label: 'Picky', kindList: [...registry.kindList, pickyKind] });
	const store = storeOf([{ ...stackOf('p', []), renderer: { type: 'picky-stack' } }, noteOf('a', 500, 0), noteOf('b', 700, 0)], [], registryPicky);
	assert.equal(store.nodeContainReasonGet('p', 'a'), '');
	const groupId = store.holdNew(['a', 'b'], { type: 'group' });
	assert.equal(store.nodeContainReasonGet('p', groupId), 'It holds cards alone.');
	assert.equal(store.holdReasonGet([groupId], { into: 'p' }), 'It holds cards alone.');
	assert.deepEqual(store.holdSiblingIdListGet([groupId], { isGroup: false }), [], 'not offered where it is refused');
	// things in it are not put under a new group there either
	const pickyStore = storeOf([{ ...stackOf('p', ['a', 'b']), renderer: { type: 'picky-stack' } }, noteOf('a', 0, 0), noteOf('b', 200, 0)], [], registryPicky);
	assert.equal(pickyStore.holdReasonGet(['a', 'b'], { type: 'group' }), 'It holds cards alone.');
});

test('a move of the tree: things go under a holding node wherever they are, never into what they hold', () => {
	const store = storeOf([stackOf('s', ['a'], { position: { x: 0, y: 0 } }), noteOf('a', 10, 10), noteOf('b', 600, 0), noteOf('c', 800, 0)]);
	const groupId = store.holdNew(['b', 'c'], { type: 'group' });
	const boxById = { s: { x: 0, y: 0, width: 400, height: 300 }, a: { x: 20, y: 60, width: 100, height: 40 }, b: { x: 600, y: 0, width: 100, height: 40 }, c: { x: 800, y: 0, width: 100, height: 40 }, [groupId]: { x: 600, y: 0, width: 300, height: 40 } };
	const geometry = { boxGet: id => boxById[id] ?? null, placedGet: () => ({ contentHeight: 50, gap: 8, innerWidth: 380, bodyLeft: 10, bodyTop: 50, scroll: 0 }) };
	// a, in the stack, into the group on the canvas (not side by side: holdPut refuses, a move does not)
	assert.match(store.holdReasonGet(['a'], { into: groupId }), /not beside them/);
	assert.equal(store.holdMoveReasonGet(['a'], groupId), '');
	assert.equal(store.holdMove(['a'], groupId, { geometry }), true);
	assert.equal(store.holdParentGet('a'), groupId);
	assert.deepEqual(store.nodeGet('s').contain.nodeIdList, []);
	assert.deepEqual(store.nodeGet('a').position, { x: 600, y: 56 }, 'under the group, in the space it lies in');
	// the group into the stack: what it holds moves into its body
	assert.equal(store.holdMove([groupId], 's', { geometry }), true);
	assert.deepEqual(store.nodeGet('s').contain.nodeIdList, [groupId]);
	assert.equal(store.holdSpaceGet('b'), 's');
	// the stack into the group it holds: refused
	assert.equal(store.holdMoveReasonGet(['s'], groupId), 'It lies inside what is moved.');
	// b out onto the canvas, where it is drawn
	assert.equal(store.holdMove(['b'], '', { geometry }), true);
	assert.equal(store.holdParentGet('b'), null);
	assert.deepEqual(store.nodeGet('b').position, { x: 600, y: 0 });
});
