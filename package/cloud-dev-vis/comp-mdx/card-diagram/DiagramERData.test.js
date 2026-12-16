import { cardRowDisplayIdListOf, cardRowDisplayItemListGet, cardRowDisplayKeepBuild, cardRowDisplayNormalize, cardRowDisplayWithout, cardViewDefaultGet, cardViewDrawBuild, cardViewListGet, cardViewListPrune, cardViewSourceOf, cardViewSwitcherIsShown, tableCardNormalize } from './TableCardData.js';
import assert from 'node:assert/strict';
import { labelCardToneOf, labelIsCard } from './EdgeLabelCard.jsx';
import { CARD_ICON_BY_NAME } from './CardIconName.js';
import test from 'node:test';
import { yamlParse } from '../../../../main/frontend/src/lib/yaml.js';
import { dataverseCardNormalize, dataverseAnchorListGet } from '../power-platform/DataverseCardData.js';
import { diagramNormalize, diagramPositionsGet, diagramLegacyConvert, cardStandaloneNormalize, diagramPlacesGet, containIndexAt, containFreePlaceOf } from './DiagramERData.js';
import { diagramDependenciesCollect, cardDiagramSourceDefaultCreate } from './DiagramERSource.js';
import { diagramSourceDefaultCreate, dataverseSourceDefaultCreate } from '../power-platform/DataverseCardSource.js';
import { dataverseEntityNodeRegistry, powerPlatformNodeRegistry } from '../power-platform/power-platform-node-registry.js';
import { cardDiagramNodeRegistry } from './card-diagram-node-registry.js';
import { diagramArrangeApply } from './DiagramArrange.js';
import { diagramArrangerScatter } from './DiagramArrangeScatter.js';

// the engine is tested on the registry of the Power Platform series, which
// holds every card variant (fixed fields, resource fields, authored fields)
const registry = powerPlatformNodeRegistry;

const nodeCreate = (id, position = 'auto') => ({ id, renderer: { type: 'dataverse-table' }, position, data: { name: id, columns: [{ id: 'value', name: 'Value' }] }, handles: [{ id: 'port', direction: 'both', anchor: { target: 'column/value', side: 'right' } }] });
const diagramCreate = () => ({ version: 1, nodes: [nodeCreate('source', { x: 0, y: 0 }), nodeCreate('target')], connections: [{ id: 'link', source: { nodeId: 'source', handleId: 'port' }, target: { nodeId: 'target', handleId: 'port' } }] });

test('Power Platform resource nodes share the graph, property anchors and connection validation', () => {
	const graph = diagramCreate();
	graph.nodes[0].renderer.type = 'power-automate';
	graph.nodes[0].data = { name: 'On update', kind: 'trigger', connector: 'Dataverse', properties: [{ id: 'filter', name: 'Filter rows', value: 'statecode eq 0' }] };
	graph.nodes[0].handles[0].anchor.target = 'property/filter';
	graph.nodes[1].renderer.type = 'business-rule';
	graph.nodes[1].data = { name: 'Require approval', kind: 'action', action: 'setRequired', table: 'account' };
	graph.nodes[1].handles[0].anchor.target = 'header';
	const result = diagramNormalize(graph, registry);
	assert.equal(result.nodes[0].data.properties[0].value, 'statecode eq 0');
	assert.equal(result.nodes[1].data.scope, 'All Forms');
	assert.equal(result.connections.length, 1);
	graph.nodes[0].data.kind = 'invented';
	assert.throws(() => diagramNormalize(graph, registry), /unsupported value/);
	graph.nodes[0].data.kind = 'trigger';
	graph.nodes[0].data.properties.push({ id: 'filter' });
	assert.throws(() => diagramNormalize(graph, registry), /Duplicate property/);
	graph.nodes[0].data.properties = [{ id: 'filter', value: false }];
	assert.throws(() => diagramNormalize(graph, registry), /must be text/);
});

test('renderer contracts stay immutable and obsolete viewport fields fail explicitly', () => {
	const input = { version: 1, nodes: [{ id: 'custom', renderer: { component: 'Custom' } }] };
	const contract = { anchorListGet: () => Object.freeze([{ id: 'port', sideList: ['left'] }]) };
	assert.equal(diagramNormalize(input, registry, () => contract).nodes[0].anchors.length, 2);
	assert.throws(() => diagramNormalize(input, registry, () => ({ ...contract, dataNormalize: () => null })), /data must be a mapping/);
	assert.throws(() => diagramNormalize({ ...input, nodes: [], zoomRange: {} }, registry), /viewport.zoom/);
	assert.throws(() => diagramNormalize({ ...input, nodes: [], viewport: { x: 20, y: 30, zoom: 1 } }, registry), /viewport.view/);
});

test('custom edge data defaults are shared by runtime and dependency collection', () => {
	const input = diagramCreate();
	input.defaults = { connection: { data: { target: 'default.md' } } };
	assert.deepEqual(diagramNormalize(input, registry).connections[0].data, { target: 'default.md' });
	const collected = [];
	input.defaults.connection.renderer = { component: 'Edge' };
	diagramDependenciesCollect(input, { componentCollect: (...args) => collected.push(args), warn: message => assert.fail(message) });
	assert.deepEqual(collected, [['Edge', { target: 'default.md' }]]);
});
test('a line\'s arrowheads are as large as its markerScale says, from its defaults too, and never 0', () => {
	const input = diagramCreate();
	assert.equal(diagramNormalize(input, registry).connections[0].markerScale, 1);
	input.defaults = { connection: { markerScale: 1.5 } };
	assert.equal(diagramNormalize(input, registry).connections[0].markerScale, 1.5);
	input.connections[0].markerScale = 2;
	assert.equal(diagramNormalize(input, registry).connections[0].markerScale, 2);
	input.connections[0].markerScale = 0;
	assert.throws(() => diagramNormalize(input, registry), /markerScale is a number above 0/);
});

test('insertion templates use the shared graph and fixed-node schemas', () => {
	assert.equal(diagramNormalize(yamlParse(diagramSourceDefaultCreate().raw), registry).connections.length, 1);
	assert.equal(cardStandaloneNormalize(yamlParse(dataverseSourceDefaultCreate().raw), dataverseEntityNodeRegistry).renderer.type, 'dataverse-table');
});

test('a component type draws and creates the kinds of its own registry only', () => {
	const base = yamlParse(cardDiagramSourceDefaultCreate().raw);
	assert.equal(diagramNormalize(base, cardDiagramNodeRegistry).nodes.length, 3);
	// the base series does not know the Dataverse kinds, and says what it knows
	assert.throws(() => diagramNormalize(diagramCreate(), cardDiagramNodeRegistry), /unknown node type "dataverse-table" \(this diagram knows: table, operator, card-note, card-brief, card-label, card-three-dots, card-database, card-icon, card-caption, card-matrix, scene-box, color-block, card-index, card-legend, card-graph, card-sheet, card-sheet-switch, card-sheet-callout, card-image, card-mark, card-comp, card-stack, group, shape, text\)/);
	assert.deepEqual(cardDiagramNodeRegistry.createEntryList.map(entry => entry.id), ['table', 'operator', 'card-note', 'card-brief', 'card-label', 'card-database', 'card-icon', 'card-matrix', 'scene-box', 'color-block', 'card-sheet-callout', 'card-mark', 'card-comp', 'card-stack', 'shape', 'text', 'connection']);
	assert.deepEqual(registry.createEntryList.map(entry => entry.id), ['table', 'operator', 'card-note', 'card-brief', 'card-label', 'card-database', 'card-icon', 'card-matrix', 'scene-box', 'color-block', 'card-sheet-callout', 'card-mark', 'card-comp', 'card-stack', 'operator-abandon', 'operator-text', 'operator-mapping', 'dataverse-table', 'dataverse-choice', 'power-automate', 'business-rule', 'shape', 'text', 'connection']);
	// the standalone Dataverse card takes a Dataverse table alone, and its older form
	assert.throws(() => cardStandaloneNormalize({ version: 1, node: { id: 'x', renderer: { type: 'table' }, data: {} } }, dataverseEntityNodeRegistry), /unknown node type "table"/);
	assert.equal(cardStandaloneNormalize({ entity: { id: 'customer', name: 'Customer', columns: [] } }, dataverseEntityNodeRegistry).id, 'customer');
});

test('nested node and inherited edge renderers delegate dependency collection', () => {
	const collected = [];
	diagramDependenciesCollect({ raw: JSON.stringify({
		defaults: { connection: { renderer: { component: 'custom/Edge' } } },
		nodes: [{ renderer: { component: 'custom/Image' }, data: { src: 'image.png' } }],
		connections: [{ data: { target: 'source.md' } }, { renderer: { type: 'straight' } }],
	}) }, { componentCollect: (...args) => collected.push(args), warn: message => assert.fail(message) });
	assert.deepEqual(collected, [['custom/Image', { src: 'image.png' }], ['custom/Edge', { target: 'source.md' }]]);
});
test('Dataverse cards share field normalization and stable row anchors', () => {
	const card = dataverseCardNormalize({ name: 'Customer', columns: [{ id: 'email', key: ' fk ', isRequired: true, description: 'Contact address' }] });
	assert.equal(card.columns[0].key, 'FK');
	assert.equal(card.columns[0].isRequired, true);
	assert.equal(card.columns[0].description, 'Contact address');
	assert.equal(dataverseAnchorListGet(card)[1].id, 'column/email');
	assert.throws(() => dataverseCardNormalize({ columns: [{ id: 'same' }, { id: 'same' }] }), /Duplicate/);
});

test('generic graph validates explicit handles and line overrides', () => {
	const input = diagramCreate();
	input.defaults = { connection: { style: { stroke: 'red', strokeWidth: 3 }, renderer: { type: 'step' } } };
	input.connections[0].style = { stroke: 'green' };
	const graph = diagramNormalize(input, registry);
	assert.equal(graph.connections[0].style.strokeWidth, 3);
	assert.equal(graph.connections[0].style.stroke, 'green');
	assert.equal(graph.connections[0].renderer.type, 'step');
	input.nodes[0].handles[0].anchor.side = 'left';
	assert.equal(diagramNormalize(input, registry).connections[0].source.handleId, 'port');
	input.connections[0].target.handleId = 'missing';
	assert.throws(() => diagramNormalize(input, registry), /missing or incompatible/);
});

test('automatic layout respects explicit rectangles and measured sizes', () => {
	const graph = diagramNormalize(diagramCreate(), registry);
	const positions = diagramPositionsGet(graph.nodes, graph.layout, { source: { width: 800, height: 900 } });
	assert.deepEqual(positions.get('source'), { x: 0, y: 0 });
	assert.ok(positions.get('target').y >= 900);
	assert.throws(() => diagramNormalize({ version: 1, nodes: [nodeCreate('bad', { x: 1 })] }, registry), /finite/);
});

test('viewport groups canvas size, camera range, zoom and minimap', () => {
	const input = diagramCreate();
	input.viewport = { size: { width: 900, height: 500 }, view: { x: -10, y: 20, zoom: 0.8 }, range: { x: [-100, 100], y: [-100, 100] }, zoom: { min: 0.2, max: 2 }, isMiniMapVisible: true };
	assert.equal(diagramNormalize(input, registry).viewport.isMiniMapVisible, true);
	input.viewport.view.zoom = 3;
	assert.throws(() => diagramNormalize(input, registry), /exceeds/);
});

test('registry renderers require a declared anchor contract and preserve custom content', () => {
	const input = { version: 1, nodes: [{ id: 'operator', renderer: { component: 'etl/Trim' }, data: { operation: 'trim' } }] };
	assert.throws(() => diagramNormalize(input, registry), /must expose/);
	const graph = diagramNormalize(input, registry, (name, placement) => {
		assert.equal(name, 'etl/Trim');
		assert.equal(placement, 'visualizationNode');
		return { anchorListGet: () => [{ id: 'body', sideList: ['left', 'right'] }] };
	});
	assert.equal(graph.nodes[0].data.operation, 'trim');
});

test('legacy conversion retains coordinates, choice identity, and shared handles', () => {
	const legacy = { tables: [{ id: 'first', columns: [{ id: 'value' }] }, { id: 'choice', kind: 'choice', position: { x: 800, y: 40 }, columns: [{ id: 'value' }] }], relationships: ['one', 'two'].map(id => ({ id, source: { tableId: 'first', columnId: 'value' }, target: { tableId: 'choice', columnId: 'value' } })) };
	const converted = diagramLegacyConvert(legacy, 760);
	const graph = diagramNormalize(converted, registry);
	assert.equal(graph.nodes[1].renderer.type, 'dataverse-choice');
	assert.equal(graph.nodes[1].handles.length, 1);
	assert.deepEqual(graph.nodes[1].position, { x: 800, y: 40 });
	assert.equal(graph.viewport.size.height, 760);
});

test('standalone card uses the same node and Dataverse data contract', () => {
	const node = nodeCreate('single');
	node.handles = [];
	assert.deepEqual(cardStandaloneNormalize({ version: 1, node }, dataverseEntityNodeRegistry), diagramNormalize({ version: 1, nodes: [node] }, registry).nodes[0]);
	assert.throws(() => cardStandaloneNormalize({ version: 1, node: { ...node, renderer: { type: 'operator' } } }, dataverseEntityNodeRegistry), /dataverse-table/);
});

test('manual routes are explicit and reject incompatible line types', () => {
	const input = diagramCreate();
	input.connections[0].route = { waypoints: [{ x: 100, y: 200 }] };
	assert.throws(() => diagramNormalize(input, registry), /unknown key "waypoints"/);
	input.connections[0].renderer = { type: 'polyline' };
	assert.equal(diagramNormalize(input, registry).connections[0].route.waypoints.length, 1);
	input.connections[0].route.waypoints[0].x = Infinity;
	assert.throws(() => diagramNormalize(input, registry), /finite/);
});

test('existing choice row handles resolve to the header without mutating authored endpoints', () => {
	const input = diagramLegacyConvert({ tables: [{ id: 'source', columns: [{ id: 'value' }] }, { id: 'choice', kind: 'choice', columns: [{ id: 'value' }] }], relationships: [{ id: 'link', source: { tableId: 'source', columnId: 'value' }, target: { tableId: 'choice', columnId: 'value' } }] });
	input.nodes[1].handles[0].anchor = { target: 'column/value', side: 'right', offset: 0.8 };
	const graph = diagramNormalize(input, registry);
	assert.deepEqual(graph.nodes[1].handles[0].anchor, { target: 'header', side: 'left', offset: 0.5 });
	assert.equal(graph.connections[0].target.handleId, input.connections[0].target.handleId);
	assert.equal(input.nodes[1].handles[0].anchor.target, 'column/value');
});

test('a color block says where its labels go, and which of them are titles', () => {
	const diagramOf = (data) => ({ version: 1, nodes: [{ id: 'b', renderer: { type: 'color-block' }, position: { x: 0, y: 0 }, size: { width: 100, height: 100 }, data, handles: [] }], connections: [] });
	assert.doesNotThrow(() => diagramNormalize(diagramOf({ labelSide: 'top', itemList: [{ id: 't', text: 'T', level: 1 }, { id: 'u', text: 'U' }] }), cardDiagramNodeRegistry));
	assert.throws(() => diagramNormalize(diagramOf({ labelSide: 'left', itemList: [] }), cardDiagramNodeRegistry), /top or the bottom/);
	assert.throws(() => diagramNormalize(diagramOf({ fill: 'none', itemList: [] }), cardDiagramNodeRegistry), /style: \{ fill: none \}/);
	assert.throws(() => diagramNormalize(diagramOf({ itemList: [{ id: 't', text: 'T', level: 3 }] }), cardDiagramNodeRegistry), /level 1 or 2/);
	const columnList = [{ id: 'a', x: 0, width: 50, text: '{{icon:database}} A' }, { id: 'b', x: 50, width: 50 }];
	assert.doesNotThrow(() => diagramNormalize(diagramOf({ itemList: [], columnTop: 10, columnList }), cardDiagramNodeRegistry));
	assert.throws(() => diagramNormalize(diagramOf({ itemList: [], columnList }), cardDiagramNodeRegistry), /columnTop/);
	assert.throws(() => diagramNormalize(diagramOf({ itemList: [], columnTop: 10, columnList: [{ id: 'a', x: 0 }] }), cardDiagramNodeRegistry), /x and width/);
	assert.throws(() => diagramNormalize(diagramOf({ itemList: [], columnTop: 10, columnList: [{ id: 'a', x: 0, width: 1, icon: 'database' }] }), cardDiagramNodeRegistry), /writes its icon in its text/);
});

test('rowDisplay: rows chosen, in any order, with breaks; the rows stay in the data', () => {
	const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
	assert.equal(cardRowDisplayNormalize(undefined, rows), undefined);
	assert.deepEqual(cardRowDisplayNormalize(['c', '...', 'a', { break: 12 }], rows), ['c', '...', 'a', { break: '12' }]);
	assert.throws(() => cardRowDisplayNormalize(['nope'], rows), /not a row/);
	assert.throws(() => cardRowDisplayNormalize(['a', 'a'], rows), /twice/);
	assert.throws(() => cardRowDisplayNormalize('a', rows), /must be a list/);
	assert.throws(() => cardRowDisplayNormalize([{ text: 'x' }], rows), /row id/);
	const item = cardRowDisplayItemListGet(['c', '...', { break: 'two' }], rows);
	assert.equal(item[0].row.id, 'c');
	assert.deepEqual([item[1].break.text, item[2].break.text], ['', 'two']);
	assert.notEqual(item[1].break.id, item[2].break.id);
	assert.equal(cardRowDisplayItemListGet(undefined, rows).length, 3);
	assert.equal(tableCardNormalize({ rows: [{ id: 'a' }], rowDisplay: ['a'] }).rowDisplay[0], 'a');
	assert.throws(() => tableCardNormalize({ rows: [{ id: 'a' }], rowDisplay: ['b'] }), /not a row/);
	assert.deepEqual(cardRowDisplayKeepBuild(['a', 'b', 'c', 'd', 'e'], ['b', 'd']), ['...', 'b', '...', 'd', '...']);
	assert.deepEqual(cardRowDisplayKeepBuild(['a', 'b', 'c', 'd'], ['a', 'b'], { textOf: (count) => `${count} more` }), ['a', 'b', { break: '2 more' }]);
	assert.deepEqual(cardRowDisplayKeepBuild(['a', 'b'], ['a', 'b']), ['a', 'b']);
});

test('a card has views, each of a mode; without any it has its plain view', () => {
	const rows = [{ id: 'a', f: '1', g: '2' }, { id: 'b', f: '3', g: '4' }];
	const fields = [{ id: 'f', label: 'F' }, { id: 'g', label: 'G' }];
	const plainOnly = tableCardNormalize({ fields, rows, rowDisplay: ['a'] });
	assert.equal(plainOnly.viewList, undefined);
	assert.deepEqual(cardViewListGet(plainOnly).map((view) => [view.id, view.mode, view.isImplicit]), [['plain', 'plain', true]]);
	assert.deepEqual(cardViewDefaultGet(plainOnly).rowDisplay, ['a']);
	assert.equal(cardViewSwitcherIsShown(plainOnly), false);
	assert.equal(cardViewSwitcherIsShown({ ...plainOnly, isViewSwitcherHidden: false }), true);
	// two views of one mode, and a default
	const data = tableCardNormalize({ fields, rows, viewDefault: 'few', viewList: [
		{ id: 'all', mode: 'row' },
		{ id: 'few', label: 'Few', mode: 'row', fieldDisplay: ['g'], rowDisplay: ['b', '...'] },
		{ id: 'one', mode: 'column', valueRowId: 'a', rowDisplay: ['g', 'f'] },
		{ id: 'data', mode: 'plain' },
	] });
	assert.equal(cardViewDefaultGet(data).id, 'few');
	assert.equal(cardViewDefaultGet({ viewList: data.viewList }).id, 'all', 'else the first');
	assert.equal(cardViewSwitcherIsShown(data), true);
	assert.equal(cardViewSwitcherIsShown({ ...data, isViewSwitcherHidden: true }), false);
	const source = cardViewSourceOf(data, 'rows');
	const few = cardViewDrawBuild(data.viewList[1], source, []);
	assert.deepEqual(few.fieldList.map((field) => field.id), ['g']);
	assert.deepEqual(few.itemList.map((item) => item.row?.id ?? 'break'), ['b', 'break']);
	assert.equal(few.anchorPrefix, 'row');
	const one = cardViewDrawBuild(data.viewList[2], source, []);
	assert.deepEqual(one.fieldList.map((field) => field.id), ['~column', '~value']);
	assert.deepEqual(one.itemList.map((item) => [item.row['~column'], item.row['~value']]), [['G', '2'], ['F', '1']]);
	assert.equal(one.anchorPrefix, 'column');
	assert.equal(cardViewDrawBuild(data.viewList[3], source, fields).isPlain, true);
	// what does not fit is refused
	const refused = (extra) => () => tableCardNormalize({ fields, rows, ...extra });
	assert.throws(refused({ viewList: [{ id: 'a', mode: 'nope' }] }), /mode must be/);
	assert.throws(refused({ viewList: [{ mode: 'row' }] }), /needs an id/);
	assert.throws(refused({ viewList: [{ id: 'a', mode: 'row' }, { id: 'a', mode: 'row' }] }), /Duplicate view/);
	assert.throws(refused({ viewList: [{ id: 'a', mode: 'row' }], viewDefault: 'b' }), /not a view/);
	assert.throws(refused({ viewDefault: 'b' }), /not a view/);
	assert.throws(refused({ viewList: [{ id: 'a', mode: 'row' }], rowDisplay: ['a'] }), /in each view/);
	assert.throws(refused({ viewList: [{ id: 'a', mode: 'column', rowDisplay: ['a'] }] }), /View "a": rowDisplay names "a"/);
	assert.throws(refused({ viewList: [{ id: 'a', mode: 'row', valueRowId: 'a' }] }), /belongs to a column view/);
	assert.throws(refused({ viewList: [{ id: 'a', mode: 'column', fieldDisplay: ['f'] }] }), /belongs to a row view/);
	assert.throws(refused({ viewList: [{ id: 'a', mode: 'column', valueRowId: 'zz' }] }), /not a record/);
	assert.throws(refused({ viewList: [{ id: 'a', mode: 'row', fieldDisplay: ['zz'] }] }), /not a column/);
	assert.throws(() => tableCardNormalize({ fields, rows: [], viewList: [{ id: 'a', mode: 'row' }] }), /needs the records/);
	// a Dataverse card: its columns are its plain rows, its records are in rows
	const dataverse = dataverseCardNormalize({ columns: [{ id: 'x', name: 'X' }, { id: 'y', name: 'Y' }], rows: [{ id: 'r', x: 1, y: 2 }], viewList: [{ id: 's', mode: 'plain', rowDisplay: ['y'] }, { id: 'r', mode: 'row' }, { id: 'v', mode: 'column', valueRowId: 'r' }] });
	const sourceDataverse = cardViewSourceOf(dataverse, 'columns');
	assert.deepEqual(cardViewDrawBuild(dataverse.viewList[1], sourceDataverse, []).fieldList.map((field) => field.label), ['X', 'Y']);
	assert.deepEqual(cardViewDrawBuild(dataverse.viewList[2], sourceDataverse, []).itemList.map((item) => item.row['~value']), ['1', '2']);
	assert.ok(dataverseAnchorListGet(dataverse).some((anchor) => anchor.id === 'row/r'));
	assert.throws(() => dataverseCardNormalize({ columns: [{ id: 'x' }], viewList: [{ id: 'r', mode: 'row' }] }), /needs the records/);
	// what the views name goes with what they name
	assert.deepEqual(cardViewListPrune(data.viewList, { columnId: 'g' })[1].fieldDisplay, undefined);
	assert.deepEqual(cardViewListPrune(data.viewList, { columnId: 'g' })[2].rowDisplay, ['f']);
	assert.equal(cardViewListPrune(data.viewList, { recordId: 'a' })[2].valueRowId, undefined);
});

test('a row break with rows behind it: every row once, and they count as shown', () => {
	const rows = ['a', 'b', 'c', 'd'].map((id) => ({ id }));
	const list = cardRowDisplayNormalize(['a', { break: 'two', rowList: ['b', 'c'] }, 'd'], rows);
	assert.deepEqual(list, ['a', { break: 'two', rowList: ['b', 'c'] }, 'd']);
	assert.deepEqual(cardRowDisplayNormalize([{ rowList: ['a'], isExpanded: true }], rows), [{ break: '', rowList: ['a'], isExpanded: true }]);
	assert.throws(() => cardRowDisplayNormalize(['a', { rowList: ['a'] }], rows), /names "a" twice/);
	assert.throws(() => cardRowDisplayNormalize([{ rowList: ['z'] }], rows), /not a row/);
	assert.throws(() => cardRowDisplayNormalize([{ rowList: [] }], rows), /must list the rows/);
	assert.throws(() => cardRowDisplayNormalize([{ rowList: ['a'], isExpanded: 'yes' }], rows), /must be a boolean/);
	assert.deepEqual(cardRowDisplayIdListOf(['a', '...', { break: 'x' }, { rowList: ['b', 'c'] }]), ['a', 'b', 'c']);
	const [, item] = cardRowDisplayItemListGet(list, rows);
	assert.deepEqual(item.break.rowList.map((row) => row.id), ['b', 'c']);
	assert.equal(item.break.isExpanded, false, 'closed unless it says otherwise');
	assert.equal(cardRowDisplayItemListGet([{ rowList: ['a'], isExpanded: true }], rows)[0].break.isExpanded, true);
	assert.equal(cardRowDisplayItemListGet(['...'], rows)[0].break.rowList, undefined, 'a plain mark has nothing behind it');
	// a row gone: out of the list, and a break losing its last row stays as a mark
	assert.deepEqual(cardRowDisplayWithout(['a', { break: 't', rowList: ['b', 'c'] }], 'b'), ['a', { break: 't', rowList: ['c'] }]);
	assert.deepEqual(cardRowDisplayWithout([{ break: 't', rowList: ['b'] }], 'b'), [{ break: 't' }]);
	assert.deepEqual(cardRowDisplayWithout([{ break: '', rowList: ['b'] }], 'b'), ['...']);
	assert.deepEqual(cardRowDisplayWithout(['a', 'b'], 'a'), ['b']);
	// generated: the rows left out stand behind their breaks
	assert.deepEqual(cardRowDisplayKeepBuild(['a', 'b', 'c', 'd', 'e'], ['b', 'd'], { isFoldable: true, textOf: (count) => `${count} rows` }), [{ break: '1 rows', rowList: ['a'] }, 'b', { break: '1 rows', rowList: ['c'] }, 'd', { break: '1 rows', rowList: ['e'] }]);
	assert.deepEqual(cardRowDisplayKeepBuild(['a', 'b'], ['b'], { isFoldable: true }), [{ rowList: ['a'] }, 'b']);
});


test('a background around other nodes is the union of their drawn rects, with its padding', () => {
	const diagram = { version: 1, nodes: [
		{ id: 'a', renderer: { type: 'card-note' }, position: { x: 0, y: 100 }, size: { width: 200, height: 'auto' }, data: { title: 'A' }, handles: [] },
		{ id: 'b', renderer: { type: 'card-note' }, position: { x: 300, y: 100 }, size: { width: 200, height: 80 }, data: { title: 'B' }, handles: [] },
		{ id: 'frame', renderer: { type: 'color-block' }, around: { nodeIdList: ['a', 'b'], padding: { top: 40, right: 10, bottom: 10, left: 10 } }, style: { fill: 'none' }, data: { itemList: [] }, handles: [] },
	], connections: [] };
	const graph = diagramNormalize(diagram, cardDiagramNodeRegistry);
	const places = diagramPlacesGet(graph.nodes, graph.layout, { a: { width: 200, height: 300 } });
	assert.deepEqual(places.positions.get('frame'), { x: -10, y: 60 });
	assert.deepEqual(places.sizeById.get('frame'), { width: 520, height: 350 });
	assert.throws(() => diagramNormalize({ ...diagram, nodes: [...diagram.nodes.slice(0, 2), { ...diagram.nodes[2], around: { nodeIdList: ['c'] } }] }, cardDiagramNodeRegistry), /not a node/);
	assert.throws(() => diagramNormalize({ ...diagram, nodes: [{ ...diagram.nodes[0], around: { nodeIdList: ['b'] } }, ...diagram.nodes.slice(1)] }, cardDiagramNodeRegistry), /only a background/);
});

test('a node pinned to a corner of the viewport is no card of the canvas: no place, no line, kept apart', () => {
	const note = (id, extra = {}) => ({ id, renderer: { type: 'card-note' }, position: { x: 0, y: 0 }, data: { title: id }, handles: [{ id: 'in', direction: 'in', anchor: { side: 'left' } }], ...extra });
	const legend = { id: 'legend', renderer: { type: 'card-legend' }, pin: 'top-right', size: { width: 200, height: 'auto' }, data: { groupList: [{ id: 'g', itemList: [{ id: 'a', label: 'A', swatch: { tone: 'blue' } }] }] } };
	const graph = diagramNormalize({ version: 1, nodes: [note('a'), legend] }, cardDiagramNodeRegistry);
	assert.deepEqual(graph.nodes.map((node) => node.id), ['a']);
	assert.deepEqual(graph.pinList.map((node) => [node.id, node.pin]), [['legend', 'top-right']]);
	assert.throws(() => diagramNormalize({ version: 1, nodes: [note('a', { pin: 'middle' })] }, cardDiagramNodeRegistry), /pin is one of/);
	assert.throws(() => diagramNormalize({ version: 1, nodes: [note('a'), note('b', { pin: 'top-left' })], connections: [{ id: 'l', source: { nodeId: 'a', handleId: 'in' }, target: { nodeId: 'b', handleId: 'in' } }] }, cardDiagramNodeRegistry), /missing or incompatible handle/);
	assert.throws(() => diagramNormalize({ version: 1, nodes: [note('a'), note('a', { pin: 'top-left' })] }, cardDiagramNodeRegistry), /a/);
	// a legend may let the diagram show through, from 0.1 to all
	assert.equal(diagramNormalize({ version: 1, nodes: [{ ...legend, data: { ...legend.data, opacity: 0.6 } }] }, cardDiagramNodeRegistry).pinList[0].data.opacity, 0.6);
	assert.throws(() => diagramNormalize({ version: 1, nodes: [{ ...legend, data: { ...legend.data, opacity: 0 } }] }, cardDiagramNodeRegistry), /opacity of a legend/);
});

test('the scatter arranger: what a line joins stands near, nothing overlaps, the same graph the same way', () => {
	const note = (id) => ({ id, renderer: { type: 'card-note' }, size: { width: 120, height: 40 }, data: { title: id }, handles: [{ id: 'out', direction: 'out', anchor: { side: 'right' } }, { id: 'in', direction: 'in', anchor: { side: 'left' } }] });
	// a star around h, a pair, one alone
	const idList = ['h', 'a', 'b', 'c', 'd', 'e', 'p', 'q', 'z'];
	const line = (from, to) => ({ id: `${from}-${to}`, source: { nodeId: from, handleId: 'out' }, target: { nodeId: to, handleId: 'in' } });
	const diagram = { nodes: idList.map(note), connections: [...['a', 'b', 'c', 'd', 'e'].map((id) => line(id, 'h')), line('p', 'q')] };
	// free: each where the forces leave it, not on a grid, and still no overlap
	for (const placement of ['free', 'grid']) {
		const { diagram: placed } = diagramArrangeApply(diagram, diagramArrangerScatter, { registry: cardDiagramNodeRegistry, placement });
		const rectOf = (id) => ({ ...placed.nodes.find((node) => node.id === id).position, width: 120, height: 40 });
		for (const one of idList) for (const other of idList) {
			if (one >= other) continue;
			const [p, q] = [rectOf(one), rectOf(other)];
			assert.ok(p.x + p.width <= q.x || q.x + q.width <= p.x || p.y + p.height <= q.y || q.y + q.height <= p.y, `${placement}: ${one} and ${other} overlap`);
		}
		const distance = (a, b) => Math.hypot(rectOf(a).x - rectOf(b).x, rectOf(a).y - rectOf(b).y);
		assert.ok(['a', 'b', 'c', 'd', 'e'].every((id) => distance(id, 'h') < distance(id, 'z')), placement);
		assert.ok(distance('p', 'q') < distance('p', 'h'), placement);
	}
	const { diagram: placed } = diagramArrangeApply(diagram, diagramArrangerScatter, { registry: cardDiagramNodeRegistry });
	const rectOf = (id) => ({ ...placed.nodes.find((node) => node.id === id).position, width: 120, height: 40 });
	// a handle on a side turns to where its lines go
	const sideOf = (nodeId, handleId) => placed.nodes.find((node) => node.id === nodeId).handles.find((handle) => handle.id === handleId).anchor.side;
	for (const id of ['a', 'b', 'c', 'd', 'e']) assert.equal(sideOf(id, 'out'), rectOf('h').x >= rectOf(id).x ? 'right' : 'left');
	// the same graph placed again: the same places, from what was computed
	assert.deepEqual(diagramArrangeApply(diagram, diagramArrangerScatter, { registry: cardDiagramNodeRegistry }).diagram.nodes.map((node) => node.position), placed.nodes.map((node) => node.position));
	assert.ok(cardDiagramNodeRegistry.arrangerList.some((item) => item.id === 'scatter'));
});
// card-diagram-impl.md#the-label-of-a-line: a line has a label or has none, and a label may have no words
test('a line has a label when it writes one, its words empty or not', () => {
	const note = id => ({ id, renderer: { type: 'card-note' }, position: { x: 0, y: 0 }, data: { title: id }, handles: [{ id: 'in', direction: 'in', anchor: { side: 'left' } }, { id: 'out', direction: 'out', anchor: { side: 'right' } }] });
	const lineOf = (id, extra = {}) => ({ id, source: { nodeId: 'a', handleId: 'out' }, target: { nodeId: 'b', handleId: 'in' }, ...extra });
	const graph = diagramNormalize({ version: 1, nodes: [note('a'), note('b')], connections: [
		lineOf('none'),
		lineOf('empty', { label: { text: '' } }),
		lineOf('words', { label: { text: 'reads' } }),
		lineOf('placed', { label: { position: 0.3 } }),
	] }, cardDiagramNodeRegistry);
	const byId = Object.fromEntries(graph.connections.map(connection => [connection.id, connection]));
	assert.deepEqual(Object.fromEntries(Object.entries(byId).map(([id, connection]) => [id, [connection.hasLabel, connection.label.text]])), {
		none: [false, ''], empty: [true, ''], words: [true, 'reads'], placed: [true, ''],
	});
	// a relationship of the old format without words gives a line without a label
	const legacy = diagramLegacyConvert({ tables: [{ id: 'a', columns: [{ id: 'x' }] }, { id: 'b', columns: [{ id: 'y' }] }], relationships: [
		{ id: 'r', source: { tableId: 'a', columnId: 'x' }, target: { tableId: 'b', columnId: 'y' } },
		{ id: 's', source: { tableId: 'a', columnId: 'x' }, target: { tableId: 'b', columnId: 'y' }, label: 'owns' },
	] });
	assert.deepEqual(legacy.connections.map(connection => connection.label), [undefined, { text: 'owns' }]);
});

test('a label whose position is set says so with true or false', () => {
	const note = id => ({ id, renderer: { type: 'card-note' }, position: { x: 0, y: 0 }, data: { title: id }, handles: [{ id: 'in', direction: 'in', anchor: { side: 'left' } }, { id: 'out', direction: 'out', anchor: { side: 'right' } }] });
	const diagramOf = label => ({ version: 1, nodes: [note('a'), note('b')], connections: [{ id: 'l', source: { nodeId: 'a', handleId: 'out' }, target: { nodeId: 'b', handleId: 'in' }, label }] });
	assert.equal(diagramNormalize(diagramOf({ text: 'x', position: 0.2, isPositionSet: true }), cardDiagramNodeRegistry).connections[0].label.isPositionSet, true);
	assert.throws(() => diagramNormalize(diagramOf({ text: 'x', isPositionSet: 'yes' }), cardDiagramNodeRegistry), /isPositionSet must be true or false/);
});

// card-diagram-impl.md#the-label-of-a-line: a label drawn as a card label names an icon, a note, a tone
test('a label drawn as a card label: its icon, its note and its tone kept, each a text', () => {
	const note = id => ({ id, renderer: { type: 'card-note' }, position: { x: 0, y: 0 }, data: { title: id }, handles: [{ id: 'in', direction: 'in', anchor: { side: 'left' } }, { id: 'out', direction: 'out', anchor: { side: 'right' } }] });
	const diagramOf = label => ({ version: 1, nodes: [note('a'), note('b')], connections: [{ id: 'l', source: { nodeId: 'a', handleId: 'out' }, target: { nodeId: 'b', handleId: 'in' }, label }] });
	const label = diagramNormalize(diagramOf({ text: 'path', icon: 'log-in', note: 'the input', tone: 'violet' }), cardDiagramNodeRegistry).connections[0].label;
	assert.deepEqual([label.text, label.icon, label.note, label.tone], ['path', 'log-in', 'the input', 'violet']);
	assert.equal(labelIsCard(label), true);
	assert.equal(labelIsCard({ text: 'path' }), false, 'words alone: the plain label');
	assert.equal(labelCardToneOf({ text: 'x', note: 'y' }), 'slate');
	assert.ok(CARD_ICON_BY_NAME['log-in'] && CARD_ICON_BY_NAME['log-out'], 'an input and an output have icons of their own');
	assert.throws(() => diagramNormalize(diagramOf({ text: 'x', icon: 3 }), cardDiagramNodeRegistry), /label.icon is a text/);
});

// card-diagram-impl.md#a-container: a stack holds cards in place; they stay cards, it lays them out
test('a container lays out the nodes it holds one under another, by its size mode', () => {
	const noteOf = (id, extra = {}) => ({ id, renderer: { type: 'card-note' }, position: { x: 900, y: 900 }, size: { width: 200, height: 60 }, data: { title: id }, handles: [], ...extra });
	const stackOf = (size, nodeIdList, extra = {}) => ({ id: 's', renderer: { type: 'card-stack' }, position: { x: 100, y: 50 }, size, data: { title: 'Stack' }, contain: { nodeIdList }, handles: [], ...extra });
	const placesOf = (nodes, option) => { const graph = diagramNormalize({ version: 1, nodes, connections: [] }, cardDiagramNodeRegistry); return diagramPlacesGet(graph.nodes, graph.layout, {}, null, option); };
	// a width: its cards take its width (less its inset), one under another after its title, its height follows
	let placed = placesOf([stackOf({ width: 320, height: 'auto' }, ['a', 'b']), noteOf('a'), noteOf('b')]);
	assert.deepEqual(placed.positions.get('a'), { x: 110, y: 90 });
	assert.deepEqual(placed.positions.get('b'), { x: 110, y: 158 });
	assert.deepEqual(placed.sizeById.get('a'), { width: 300 });
	assert.deepEqual(placed.sizeById.get('s'), { width: 320, height: 40 + 60 + 8 + 60 + 10 });
	// its own size: as wide as its widest card, the cards keep where they are in it
	placed = placesOf([stackOf({ width: 'auto', height: 'auto' }, ['a', 'b']), noteOf('a', { size: { width: 340, height: 60 } }), noteOf('b')]);
	assert.equal(placed.sizeById.get('s').width, 340 + 20);
	assert.equal(placed.sizeById.get('b').width, 340);
	// empty: the room of its body
	assert.deepEqual(placesOf([stackOf({ width: 320, height: 'auto' }, [])]).sizeById.get('s'), { width: 320, height: 40 + 56 + 10 });
	// a height given: what does not fit its body is cut, and scrolls
	placed = placesOf([stackOf({ width: 320, height: 120 }, ['a', 'b']), noteOf('a'), noteOf('b')]);
	assert.deepEqual(placed.sizeById.get('s'), { width: 320, height: 120 });
	assert.equal(placed.containById.get('s').scrollMax, 128 - 70);
	assert.deepEqual(placed.clipById.get('b'), { top: 0, bottom: 158 + 60 - 160, isHidden: false });
	placed = placesOf([stackOf({ width: 320, height: 120 }, ['a', 'b']), noteOf('a'), noteOf('b')], { scrollById: new Map([['s', 500]]) });
	assert.equal(placed.containById.get('s').scroll, 58, 'kept within what it can scroll');
	assert.deepEqual(placed.positions.get('a'), { x: 110, y: 90 - 58 });
	assert.equal(placed.clipById.get('a').top, 58);
	// a container in a container: sized first, then placed in its parent's body
	placed = placesOf([stackOf({ width: 320, height: 'auto' }, ['inner']), { ...stackOf({ width: 'auto', height: 'auto' }, ['a']), id: 'inner' }, noteOf('a')]);
	assert.deepEqual(placed.positions.get('inner'), { x: 110, y: 90 });
	assert.deepEqual(placed.positions.get('a'), { x: 120, y: 130 });
	assert.equal(placed.sizeById.get('a').width, 280);
	// what a container may hold, read and refused
	const graphOf = nodes => diagramNormalize({ version: 1, nodes, connections: [] }, cardDiagramNodeRegistry);
	assert.throws(() => graphOf([stackOf({ width: 320, height: 'auto' }, ['zz'])]), /names zz, which is not a node/);
	assert.throws(() => graphOf([stackOf({ width: 320, height: 'auto' }, ['a']), { ...stackOf({ width: 320, height: 'auto' }, ['a']), id: 't' }, noteOf('a')]), /held by two containers/);
	assert.throws(() => graphOf([stackOf({ width: 320, height: 'auto' }, ['t']), { ...stackOf({ width: 320, height: 'auto' }, ['s']), id: 't' }]), /in a circle/);
	assert.throws(() => graphOf([noteOf('a', { contain: { nodeIdList: [] } })]), /only a container/);
});

// card-diagram-impl.md#the-footer-of-a-container: a strip across its bottom, whatever its layout
test('a container may have a footer: its room kept at its bottom in every layout, its mode read', () => {
	const noteOf = id => ({ id, renderer: { type: 'card-note' }, position: { x: 900, y: 900 }, size: { width: 200, height: 60 }, data: { title: id }, handles: [] });
	const stackOf = (size, data, footer) => ({ id: 's', renderer: { type: 'card-stack' }, position: { x: 100, y: 50 }, size, data: { title: 'Stack', ...data }, contain: { nodeIdList: ['a', 'b'], ...(footer === undefined ? {} : { footer }) }, handles: [] });
	const graphOf = nodes => diagramNormalize({ version: 1, nodes, connections: [] }, cardDiagramNodeRegistry);
	const placesOf = nodes => { const graph = graphOf(nodes); return diagramPlacesGet(graph.nodes, graph.layout, {}, null); };
	const footer = { mode: 'text', text: 'Due {{icon:clock}} Friday' };
	// read: its mode and words; the bottom inset grows by its height
	const stack = graphOf([stackOf({ width: 320, height: 'auto' }, {}, footer), noteOf('a'), noteOf('b')]).nodes[0];
	assert.deepEqual(stack.contain.footer, footer);
	assert.equal(stack.contain.layout.inset.bottom, 10 + 28);
	assert.equal(stack.contain.layout.footerHeight, 28);
	assert.equal(graphOf([stackOf({ width: 320, height: 'auto' }, {}), noteOf('a'), noteOf('b')]).nodes[0].contain.footer, null);
	assert.deepEqual(graphOf([stackOf({ width: 320, height: 'auto' }, {}, {}), noteOf('a'), noteOf('b')]).nodes[0].contain.footer, { mode: 'text', text: '' }, 'no words: an empty footer');
	// one under another, side by side, a grid: what it holds stands above it, the box grows by it
	for (const direction of ['column', 'row', 'grid']) {
		const placed = placesOf([stackOf({ width: 320, height: 'auto' }, { direction }, footer), noteOf('a'), noteOf('b')]);
		const contain = placed.containById.get('s');
		assert.equal(placed.sizeById.get('s').height, 40 + contain.contentHeight + 10 + 28, direction);
		assert.equal(contain.bodyTop + contain.bodyHeight, 50 + placed.sizeById.get('s').height - 10 - 28, direction);
	}
	// a height given: the body is what the title and the footer leave
	const placed = placesOf([stackOf({ width: 320, height: 120 }, {}, footer), noteOf('a'), noteOf('b')]);
	assert.equal(placed.containById.get('s').bodyHeight, 120 - 40 - 38);
	// refused
	assert.throws(() => graphOf([stackOf({ width: 320, height: 'auto' }, {}, 'Due Friday'), noteOf('a'), noteOf('b')]), /contain.footer is \{ mode, text \}/);
	assert.throws(() => graphOf([stackOf({ width: 320, height: 'auto' }, {}, { mode: 'sum' }), noteOf('a'), noteOf('b')]), /footer.mode is one of text/);
});

// card-diagram-impl.md#a-container: side by side, in a grid, and where a card dropped on it goes
test('a container lays out side by side or in a grid, and says where a card dropped on it goes', () => {
	const noteOf = (id, extra = {}) => ({ id, renderer: { type: 'card-note' }, position: { x: 900, y: 900 }, size: { width: 200, height: 60 }, data: { title: id }, handles: [], ...extra });
	const stackOf = (size, nodeIdList, data = {}) => ({ id: 's', renderer: { type: 'card-stack' }, position: { x: 100, y: 50 }, size, data: { title: 'Stack', ...data }, contain: { nodeIdList }, handles: [] });
	const placesOf = (nodes) => { const graph = diagramNormalize({ version: 1, nodes, connections: [] }, cardDiagramNodeRegistry); return diagramPlacesGet(graph.nodes, graph.layout, {}, null); };
	// side by side, a width: equal shares of it, one row as high as its highest card
	let placed = placesOf([stackOf({ width: 320, height: 'auto' }, ['a', 'b'], { direction: 'row' }), noteOf('a'), noteOf('b')]);
	assert.deepEqual(placed.positions.get('a'), { x: 110, y: 90 });
	assert.deepEqual(placed.positions.get('b'), { x: 110 + 146 + 8, y: 90 });
	assert.deepEqual(placed.sizeById.get('b'), { width: 146 });
	assert.deepEqual(placed.sizeById.get('s'), { width: 320, height: 40 + 60 + 10 });
	// side by side, its own size: each card its own width, the stack as wide as all of them
	placed = placesOf([stackOf({ width: 'auto', height: 'auto' }, ['a', 'b'], { direction: 'row' }), noteOf('a'), noteOf('b', { size: { width: 240, height: 60 } })]);
	assert.deepEqual(placed.positions.get('b'), { x: 110 + 200 + 8, y: 90 });
	assert.deepEqual(placed.sizeById.get('b'), { width: 240 });
	assert.equal(placed.sizeById.get('s').width, 10 + 200 + 8 + 240 + 10);
	// a grid of two columns: rows of two, read left to right, then top to bottom
	placed = placesOf([stackOf({ width: 320, height: 'auto' }, ['a', 'b', 'c'], { direction: 'grid', columnCount: 2 }), noteOf('a'), noteOf('b'), noteOf('c')]);
	assert.deepEqual(placed.positions.get('c'), { x: 110, y: 90 + 60 + 8 });
	assert.deepEqual(placed.sizeById.get('s'), { width: 320, height: 40 + 60 + 8 + 60 + 10 });
	const grid = placed.containById.get('s');
	assert.equal(grid.direction, 'grid');
	assert.equal(grid.columnCount, 2);
	// where a card dropped goes: before the first card standing after the point
	assert.equal(containIndexAt(grid, { x: 120, y: 100 }), 0);
	assert.equal(containIndexAt(grid, { x: 300, y: 100 }), 1);
	assert.equal(containIndexAt(grid, { x: 400, y: 100 }), 2);
	assert.equal(containIndexAt(grid, { x: 120, y: 170 }), 2, 'a row below: after the whole row above');
	assert.equal(containIndexAt(grid, { x: 200, y: 170 }), 3);
	assert.equal(containIndexAt(grid, { x: 400, y: 100 }, 'a'), 1, 'the card dragged is not counted');
	assert.equal(containIndexAt(grid, null), 3, 'nowhere in particular: at the end');
	// one under another: by the middles of the cards
	const column = placesOf([stackOf({ width: 320, height: 'auto' }, ['a', 'b']), noteOf('a'), noteOf('b')]).containById.get('s');
	assert.equal(column.columnCount, 1);
	assert.deepEqual([100, 130, 300].map(y => containIndexAt(column, { x: 0, y })), [0, 1, 2]);
	// what a stack says of its layout, read and refused
	assert.throws(() => placesOf([stackOf({ width: 320, height: 'auto' }, [], { direction: 'spiral' })]), /lays out its cards as column, row, grid/);
	assert.throws(() => placesOf([stackOf({ width: 320, height: 'auto' }, [], { direction: 'grid', columnCount: 1.5 })]), /whole number, 1 or more/);
});

// card-diagram-impl.md#laid-out-freely: each where it is put in the body, else where the grid puts it
test('a container laid out freely places each card where it is put in its body, else in its grid', () => {
	const noteOf = (id, extra = {}) => ({ id, renderer: { type: 'card-note' }, size: { width: 200, height: 60 }, data: { title: id }, handles: [], ...extra });
	const stackOf = (size, nodeIdList) => ({ id: 's', renderer: { type: 'card-stack' }, position: { x: 100, y: 50 }, size, data: { title: 'Stack', direction: 'free', columnCount: 2 }, contain: { nodeIdList }, handles: [] });
	const placesOf = (nodes, scrollById) => { const graph = diagramNormalize({ version: 1, nodes, connections: [] }, cardDiagramNodeRegistry); return diagramPlacesGet(graph.nodes, graph.layout, {}, null, { scrollById }); };
	// a has a place in the body; b none: the second cell of the grid, as wide as a cell (no width written)
	let placed = placesOf([stackOf({ width: 420, height: 'auto' }, ['a', 'b']), noteOf('a', { position: { x: 30, y: 120 } }), noteOf('b', { size: { width: 'auto', height: 60 } })]);
	assert.deepEqual(placed.positions.get('a'), { x: 110 + 30, y: 90 + 120 });
	assert.deepEqual(placed.sizeById.get('a'), { width: 200 }, 'a width written is kept');
	assert.deepEqual(placed.positions.get('b'), { x: 110 + 196 + 8, y: 90 });
	assert.deepEqual(placed.sizeById.get('b'), { width: 196 });
	assert.equal(placed.sizeById.get('s').height, 40 + 120 + 60 + 10, 'its height follows the lowest card');
	const free = placed.containById.get('s');
	assert.equal(free.direction, 'free');
	assert.equal(containIndexAt(free, { x: 120, y: 100 }), 2, 'dropped anywhere: after the others');
	// kept inside the width of the body, never above or left of it
	placed = placesOf([stackOf({ width: 420, height: 'auto' }, ['a']), noteOf('a', { position: { x: 900, y: -40 } })]);
	assert.deepEqual(placed.positions.get('a'), { x: 110 + 400 - 200, y: 90 });
	// a height given: what is below scrolls, the body scrolled moves the cards
	placed = placesOf([stackOf({ width: 420, height: 200 }, ['a']), noteOf('a', { position: { x: 0, y: 300 } })], new Map([['s', 100]]));
	assert.equal(placed.containById.get('s').scrollMax, 300 + 60 - (200 - 40 - 10));
	assert.deepEqual(placed.positions.get('a'), { x: 110, y: 90 + 300 - 100 });
	// a place given from a point of the diagram: from the body's corner, the body scrolled, inside its width
	const body = placed.containById.get('s');
	assert.deepEqual(containFreePlaceOf(body, { x: 150, y: 120 }, 200), { x: 40, y: 130 });
	assert.deepEqual(containFreePlaceOf(body, { x: 0, y: 0 }, 200), { x: 0, y: 10 });
	assert.deepEqual(containFreePlaceOf(body, { x: 600, y: 120 }, 200), { x: 200, y: 130 });
});

// card-diagram-usage.md#a-stack: a stack of the parts of one thing says no count
test('a stack may leave its count out: isCountHidden, true or false', () => {
	const noteOf = id => ({ id, renderer: { type: 'card-note' }, position: { x: 900, y: 900 }, size: { width: 200, height: 60 }, data: { title: id }, handles: [] });
	const stackOf = data => ({ id: 's', renderer: { type: 'card-stack' }, position: { x: 100, y: 50 }, size: { width: 320, height: 'auto' }, data: { title: 'Stack', ...data }, contain: { nodeIdList: ['a', 'b'] }, handles: [] });
	const graphOf = nodes => diagramNormalize({ version: 1, nodes, connections: [] }, cardDiagramNodeRegistry);
	assert.equal(graphOf([stackOf({ isCountHidden: true }), noteOf('a'), noteOf('b')]).nodes[0].data.isCountHidden, true);
	assert.throws(() => graphOf([stackOf({ isCountHidden: 'yes' }), noteOf('a'), noteOf('b')]), /isCountHidden of a stack is true or false/);
});

// card-diagram-usage.md#which-card: a database's fill and edge are set as a shape's
test('a database card takes a fill and an edge of its own', () => {
	const databaseOf = style => ({ id: 'db', renderer: { type: 'card-database' }, position: { x: 0, y: 0 }, size: { width: 120, height: 76 }, style, data: { title: 'Source', isBandHidden: true }, handles: [] });
	const graph = diagramNormalize({ version: 1, nodes: [databaseOf({ fill: '#e5e5e5', stroke: '#525252' })], connections: [] }, cardDiagramNodeRegistry);
	assert.deepEqual(graph.nodes[0].style, { fill: '#e5e5e5', stroke: '#525252' });
	assert.throws(() => diagramNormalize({ version: 1, nodes: [databaseOf({ stroke: 'pink' })], connections: [] }, cardDiagramNodeRegistry), /db\.style\.stroke is a tone/);
});

test('a node its holder is making: its pending state read and checked, kept on the node drawn', async () => {
	const { nodePendingRead } = await import('./DiagramNodePending.js');
	const graph = {
		version: 1,
		nodes: [
			{ id: 'made', renderer: { type: 'card-note' }, position: { x: 0, y: 0 }, size: { width: 190, height: 'auto' }, data: { title: 'A' } },
			{ id: 'making', renderer: { type: 'card-note' }, position: { x: 300, y: 0 }, size: { width: 190, height: 'auto' }, data: { title: 'B' }, pending: { state: 'failed', message: 'Not made: refused', actionList: [{ id: 'retry', label: 'Try again' }, { id: 'discard', label: 'Discard', isDanger: true }] } },
		],
		connections: [],
	};
	const result = diagramNormalize(graph, cardDiagramNodeRegistry);
	const byId = new Map(result.nodes.map((node) => [node.id, node]));
	assert.equal(byId.get('made').pending, undefined);
	assert.deepEqual(byId.get('making').pending, { state: 'failed', message: 'Not made: refused', actionList: [{ id: 'retry', label: 'Try again', title: '', isDanger: false }, { id: 'discard', label: 'Discard', title: '', isDanger: true }] });
	assert.deepEqual(nodePendingRead({ state: 'making' }), { state: 'making', message: '', actionList: [] });
	assert.throws(() => diagramNormalize({ ...graph, nodes: [{ ...graph.nodes[1], pending: { state: 'later' } }] }, cardDiagramNodeRegistry), /pending.state is one of making, unconfirmed, failed/);
	assert.throws(() => nodePendingRead({ state: 'making', actionList: [{ label: 'x' }] }, 'n'), /actionList\[0\]/);
});

test('a legend entry with a toggleKey shows or hides its kind: the keys in order, the class of a kind, its words checked', async () => {
	const { cardLegendNormalize, cardLegendToggleKeyList, legendKeyClassOf } = await import('./CardLegendData.js');
	const data = { groupList: [{ id: 'g', itemList: [{ id: 'a', label: 'A', line: { color: '#000' }, toggleKey: 'rule' }, { id: 'b', label: 'B', line: { color: '#111' }, toggleKey: 'key line' }, { id: 'c', label: 'C', swatch: { tone: 'blue' } }, { id: 'd', label: 'D', line: { color: '#222' }, toggleKey: 'rule' }] }] };
	assert.deepEqual(cardLegendToggleKeyList(cardLegendNormalize(data)), ['rule', 'key line']);
	assert.equal(legendKeyClassOf('rule'), 'doc-legend-key-rule');
	assert.equal(legendKeyClassOf('key line'), 'doc-legend-key-key_line');
	assert.equal(legendKeyClassOf(''), '');
	assert.throws(() => cardLegendNormalize({ groupList: [{ id: 'g', itemList: [{ id: 'a', label: 'A', line: { color: '#000' }, toggleKey: 3 }] }] }), /toggleKey/);
});


// the mark of the base series (CardMarkData.js): a thing at a glance, its shape said by its data
test('card-mark: a mark of any thing, its handles drawn on the mark, its outline by the shape of its data', () => {
	const markOf = (data, extra = {}) => ({ id: 'app', renderer: { type: 'card-mark' }, position: { x: 0, y: 0 }, data, handles: [{ id: 'out', direction: 'out', anchor: { side: 'bottom' } }, { id: 'in', direction: 'in', anchor: { side: 'left' } }], ...extra });
	const node = diagramNormalize({ version: 1, nodes: [markOf({ title: 'The page', text: 'a browser', icon: 'dashboard', tone: 'blue', shape: 'circle' })], connections: [] }, cardDiagramNodeRegistry).nodes[0];
	const { contract } = cardDiagramNodeRegistry.kindByType['card-mark'];
	// a handle at the bottom stands under the words, the others on the mark
	assert.deepEqual(node.handles.map((handle) => contract.anchorBodyDrawn[handle.anchor.side]), ['foot', 'mark']);
	assert.equal(contract.anchorOutlineOf(node, 'mark'), 'ellipse');
	assert.equal(contract.anchorOutlineOf({ data: { title: 'x' } }, 'mark'), 'rect');
	assert.equal(contract.anchorOutlineOf({ data: { shape: 'cylinder' } }, 'mark'), 'cylinder');
	assert.deepEqual((({ title, text, tone }) => ({ title, text, tone }))(contract.markContentGet(node.data)), { title: 'The page', text: 'a browser', tone: 'blue' });
	assert.throws(() => diagramNormalize({ version: 1, nodes: [markOf({ title: 'x', shape: 'star' })], connections: [] }, cardDiagramNodeRegistry), /shape is one of tile, circle, cylinder/);
	assert.throws(() => diagramNormalize({ version: 1, nodes: [markOf({ title: 'x', tone: 'pink' })], connections: [] }, cardDiagramNodeRegistry), /tone is one of/);
});
