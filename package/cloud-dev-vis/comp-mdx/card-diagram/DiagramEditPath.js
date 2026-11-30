import { cardSchemaGet, nodePropertyListGet } from './TableCardSchema.js';
import { endpointIsDangling } from './DiagramERData.js';
import { selectTargetOfKey } from './DiagramSelect.js';

// The path of the edit card (card-diagram-impl.md#the-path-of-the-edit-card): where
// the author is in the principal of the card (a node, or a line by itself),
// as a list of segments. The path is the one state the card is drawn from:
// its tabs, the view of the tab (a list, or the detail of one thing), and
// what the canvas highlights are all read off the path (pathResolve). Every
// gesture that focuses something (a click on a row, on a tab, on a segment
// of the path bar) is a change of the path, and a change of the data that
// takes a subject away (a removed row) is answered by a redirect.
//
//   segment kinds
//     node        { kind: 'node', id }                        the root: a card
//     connection  { kind: 'connection', id }                  the root: a line selected by itself
//     selection   { kind: 'selection', keyList }              the root: many things selected at once
//                                                             (DiagramSelect.js: node:<id>, connection:<id>);
//                                                             nothing follows it. Of fewer than two
//                                                             things it is the path of that one, or none
//     prop        { kind: 'prop', id }                        a property of the card (a head field, the description)
//     rows        { kind: 'rows' }                            the rows of the card (its columns, options, properties)
//     row         { kind: 'row', id | index | name }          one row
//     field       { kind: 'field', id | index | name }        under a row: that cell; under fields: the field
//     fields      { kind: 'fields' }                          the fields of the card (its columns)
//     lines       { kind: 'lines' }                           the connections at the handles of the card
//     line        { kind: 'line', id | index }                one of them
//     anchors     { kind: 'anchors' }                         under a line: its anchor points
//     anchor      { kind: 'anchor', id | index }              one of them (card-diagram-connection-line.md)
//     handles     { kind: 'handles' }                         the node handles of the node: where lines attach
//                                                             (the mode of its handles: DiagramNodeHandle.js)
//     handle      { kind: 'handle', id | index }              one of them
//     views       { kind: 'views' }                           the views of the card (TableCardData.js)
//     view        { kind: 'view', id | index }                one of them
//     rowDisplay  { kind: 'rowDisplay' }                      what the view shown draws: its rows and row breaks
//     rowBreak    { kind: 'rowBreak', index }                 a row break, by its place in that list
//
// A segment names its subject by id, or by index or name instead: the three
// spellings route to the same display, and the path the store keeps is the
// canonical one (ids). A collection may also be spelled with the word the
// card uses for it ('columns' for the rows of a Dataverse table, 'columns'
// for the fields of a generic table): the schema's own plural.
//
//   display   what the card shows for a path
//     principal      'node' | 'connection' | 'selection'
//     nodeId, connectionId, rowId, fieldId, propId, anchorId, handleId   the subjects, null when none
//     keyList        of a selection: what it holds, in the order it was selected
//     tab            table | row | column | cell | line | handle | selection
//     view           'detail' | 'list'
//
// A tab is a mode of the thing selected (card-diagram-impl.md#object-first-then-its-mode): what its
// card and the canvas show of it, until another tab or another thing is chosen.
export const cardTabList = ['table', 'row', 'column', 'cell', 'line', 'handle'];

const pathHopMax = 12;
const nodePropertyIdList = ['name', 'nameLogical', 'label', 'description'];

export function segmentIs(segment, kind) {
	return Boolean(segment) && segment.kind === kind;
}

// an item segment under a collection: its kind, or the kind 'item' that a
// bare key=value takes in the text form (the collection says what it is)
function segmentIsItem(segment, kind) {
	return Boolean(segment) && (segment.kind === kind || segment.kind === 'item');
}

export function pathEquals(a, b) {
	if (a === b) return true;
	if (!a || !b || a.length !== b.length) return false;
	return a.every((segment, index) => segment.kind === b[index].kind && segment.id === b[index].id && segment.index === b[index].index && segment.name === b[index].name && keyListEquals(segment.keyList, b[index].keyList));
}

function keyListEquals(a, b) {
	if (a === b) return true;
	if (!a || !b || a.length !== b.length) return false;
	return a.every((key, index) => key === b[index]);
}

// the path of what a key of a selection names alone: a card, or a line by itself
export function selectKeyPathOf(key) {
	const target = selectTargetOfKey(key);
	if (target?.kind === 'node') return [{ kind: 'node', id: target.nodeId }];
	if (target?.kind === 'line') return [{ kind: 'connection', id: target.connectionId }];
	return [];
}

// the path of a list of keys: none, the one thing, or a selection of them all
export function selectionPathOf(keyList) {
	const list = [...new Set((keyList ?? []).map(String))];
	if (list.length === 0) return [];
	if (list.length === 1) return selectKeyPathOf(list[0]);
	return [{ kind: 'selection', keyList: list }];
}

// whether a key names something of the draft
function selectKeyExists(key, store) {
	const target = selectTargetOfKey(key);
	if (target?.kind === 'node') return Boolean(store.nodeGet(target.nodeId));
	if (target?.kind === 'line') return Boolean(store.connectionGet(target.connectionId));
	return false;
}

// the id of a row read from a row segment: by id, by index, or by name (the
// value of the row's first field, or its name)
function rowFind(rows, schema, segment) {
	if (segment.id !== undefined) return rows.find(row => row.id === segment.id);
	if (segment.index !== undefined) return rows[Number(segment.index)];
	if (segment.name !== undefined) return rows.find(row => rowNameGet(row, schema) === segment.name);
	return undefined;
}

function fieldFind(fieldList, segment) {
	if (segment.id !== undefined) return fieldList.find(field => field.id === segment.id);
	if (segment.index !== undefined) return fieldList[Number(segment.index)];
	if (segment.name !== undefined) return fieldList.find(field => field.label === segment.name);
	return undefined;
}

function anchorFind(anchorList, segment) {
	if (segment.id !== undefined) return anchorList.find(anchor => anchor.id === segment.id);
	if (segment.index !== undefined) return anchorList[Number(segment.index)];
	return undefined;
}

// what follows a line in a path: its anchors, or one of them. the path of the line
// and the display it stands for are given; a segment naming nothing goes up one level
function lineRestResolve(linePath, display, connection, restList, store) {
	const [first, second] = restList;
	if (!first) return { path: linePath, display };
	if (!segmentIs(first, 'anchors')) return { redirect: linePath };
	const listPath = [...linePath, { kind: 'anchors' }];
	if (!second) return { path: listPath, display: { ...display, view: 'list', isAnchors: true } };
	if (!segmentIsItem(second, 'anchor')) return { redirect: listPath };
	const anchor = anchorFind(store.connectionRouteAnchorListGet(connection), second);
	if (!anchor) return { redirect: listPath };
	const canonical = [...listPath, { kind: 'anchor', id: anchor.id }];
	if (restList.length > 2) return { redirect: canonical };
	return { path: canonical, display: { ...display, anchorId: anchor.id } };
}

function lineFind(lineList, segment) {
	if (segment.id !== undefined) return lineList.find(connection => connection.id === segment.id);
	if (segment.index !== undefined) return lineList[Number(segment.index)];
	if (segment.name !== undefined) return lineList.find(connection => connection.label?.text === segment.name);
	return undefined;
}

export function rowNameGet(row, schema) {
	const first = schema?.fieldList[0]?.id;
	return String(row?.name ?? (first ? row?.[first] : undefined) ?? row?.id ?? '');
}

// the connections attached to any handle of a node, in document order
export function nodeLineListGet(store, nodeId) {
	return store.connections.filter(connection => ['source', 'target'].some(role => !endpointIsDangling(connection[role]) && connection[role].nodeId === nodeId));
}

// a collection segment spelled with the card's own word for it
function collectionKindGet(segment, schema) {
	const kind = String(segment?.kind ?? '').toLowerCase();
	if (['rows', 'fields', 'lines', 'handles'].includes(kind)) return kind;
	if (schema && kind === schema.labelRowPlural.toLowerCase()) return 'rows';
	if (schema && kind === schema.labelFieldPlural.toLowerCase()) return 'fields';
	return null;
}

const displayOf = (base, extra) => ({ principal: 'node', connectionId: null, rowId: null, fieldId: null, propId: null, anchorId: null, handleId: null, view: 'detail', ...base, ...extra });

// a handle of a node by its id or its place in the list of its handles
function handleFind(handleList, segment) {
	if (segment.id !== undefined) return handleList.find(handle => handle.id === segment.id);
	if (segment.index !== undefined) return handleList[Number(segment.index)];
	return undefined;
}

// one resolution step: the display of a path, or where the path redirects
// to when a segment names nothing (the parent collection, the root, or
// nothing at all when the principal is gone)
export function pathResolveStep(path, store) {
	if (!path?.length) return { path: [], display: null };
	const [root, ...rest] = path;
	// many things at once: what is still there of them; one left is that one, none is nothing
	if (segmentIs(root, 'selection')) {
		const keyList = [...new Set((root.keyList ?? []).map(String))].filter(key => selectKeyExists(key, store));
		if (keyList.length < 2) return { redirect: selectionPathOf(keyList) };
		if (rest.length || !keyListEquals(keyList, root.keyList)) return { redirect: [{ kind: 'selection', keyList }] };
		return { path: [{ kind: 'selection', keyList }], display: { principal: 'selection', keyList, nodeId: null, connectionId: null, rowId: null, fieldId: null, propId: null, anchorId: null, handleId: null, tab: 'selection', view: 'detail' } };
	}
	if (segmentIs(root, 'connection')) {
		const connection = store.connectionGet(root.id);
		if (!connection) return { redirect: [] };
		return lineRestResolve([{ kind: 'connection', id: root.id }], { principal: 'connection', nodeId: null, connectionId: root.id, rowId: null, fieldId: null, propId: null, anchorId: null, handleId: null, tab: 'line', view: 'detail' }, connection, rest, store);
	}
	if (!segmentIs(root, 'node')) return { redirect: [] };
	const node = store.nodeGet(root.id);
	if (!node) return { redirect: [] };
	const nodeId = node.id;
	const nodeSegment = { kind: 'node', id: nodeId };
	const schema = cardSchemaGet(node, store.registry);
	if (!rest.length) return { path: [nodeSegment], display: displayOf({ nodeId, tab: 'table' }) };
	const [second, third, fourth] = rest;
	if (segmentIs(second, 'prop')) {
		const allowed = nodePropertyListGet(node, store.registry).map(item => item.id);
		if (!allowed.includes(second.id) && !nodePropertyIdList.includes(second.id)) return { redirect: [nodeSegment] };
		return { path: [nodeSegment, { kind: 'prop', id: second.id }], display: displayOf({ nodeId, propId: second.id, tab: 'table' }) };
	}
	if (segmentIs(second, 'views')) {
		if (!schema) return { redirect: [nodeSegment] };
		const listPath = [nodeSegment, { kind: 'views' }];
		if (!third) return { path: listPath, display: displayOf({ nodeId, tab: 'table', view: 'list', isViews: true }) };
		if (!segmentIsItem(third, 'view')) return { redirect: listPath };
		const viewList = node.data?.viewList ?? [];
		const viewItem = third.id !== undefined ? viewList.find(item => item.id === third.id) : viewList[Number(third.index)];
		if (!viewItem) return { redirect: listPath };
		return { path: [...listPath, { kind: 'view', id: viewItem.id }], display: displayOf({ nodeId, tab: 'table', isViews: true, viewId: viewItem.id }) };
	}
	if (segmentIs(second, 'rowDisplay')) {
		if (!schema) return { redirect: [nodeSegment] };
		const listPath = [nodeSegment, { kind: 'rowDisplay' }];
		if (!third) return { path: listPath, display: displayOf({ nodeId, tab: 'row', view: 'list', isRowDisplay: true }) };
		const entry = store.cardViewGet(nodeId).rowDisplay?.[third.index];
		if (!segmentIs(third, 'rowBreak') || entry === undefined || (typeof entry === 'string' && entry !== '...')) return { redirect: listPath };
		return { path: [...listPath, { kind: 'rowBreak', index: third.index }], display: displayOf({ nodeId, tab: 'row', isRowDisplay: true, rowBreakIndex: third.index }) };
	}
	const collection = collectionKindGet(second, schema);
	if (!collection) return { redirect: [nodeSegment] };
	if (collection === 'lines') {
		const lineList = nodeLineListGet(store, nodeId);
		const listPath = [nodeSegment, { kind: 'lines' }];
		if (!third) return { path: listPath, display: displayOf({ nodeId, tab: 'line', view: 'list' }) };
		if (!segmentIsItem(third, 'line')) return { redirect: listPath };
		const connection = lineFind(lineList, third);
		if (!connection) return { redirect: listPath };
		return lineRestResolve([...listPath, { kind: 'line', id: connection.id }], displayOf({ nodeId, connectionId: connection.id, tab: 'line' }), connection, rest.slice(2), store);
	}
	// the handles of any node, with rows or without
	if (collection === 'handles') {
		const listPath = [nodeSegment, { kind: 'handles' }];
		if (!third) return { path: listPath, display: displayOf({ nodeId, tab: 'handle', view: 'list' }) };
		if (!segmentIsItem(third, 'handle')) return { redirect: listPath };
		const handle = handleFind(node.handles ?? [], third);
		if (!handle) return { redirect: listPath };
		const canonical = [...listPath, { kind: 'handle', id: handle.id }];
		if (fourth) return { redirect: canonical };
		return { path: canonical, display: displayOf({ nodeId, handleId: handle.id, tab: 'handle' }) };
	}
	if (!schema) return { redirect: [nodeSegment] };
	if (collection === 'fields') {
		const listPath = [nodeSegment, { kind: 'fields' }];
		if (!third) return { path: listPath, display: displayOf({ nodeId, tab: 'column', view: 'list' }) };
		if (!segmentIsItem(third, 'field')) return { redirect: listPath };
		const field = fieldFind(schema.fieldList, third);
		if (!field) return { redirect: listPath };
		const canonical = [...listPath, { kind: 'field', id: field.id }];
		if (fourth) return { redirect: canonical };
		return { path: canonical, display: displayOf({ nodeId, fieldId: field.id, tab: 'column' }) };
	}
	const rows = store.rowsGet(node);
	const listPath = [nodeSegment, { kind: 'rows' }];
	if (!third) return { path: listPath, display: displayOf({ nodeId, tab: 'row', view: 'list' }) };
	if (!segmentIsItem(third, 'row')) return { redirect: listPath };
	const row = rowFind(rows, schema, third);
	if (!row) return { redirect: listPath };
	const rowPath = [...listPath, { kind: 'row', id: row.id }];
	if (!fourth) return { path: rowPath, display: displayOf({ nodeId, rowId: row.id, tab: 'row' }) };
	if (!segmentIsItem(fourth, 'field')) return { redirect: rowPath };
	const field = fieldFind(schema.fieldList, fourth);
	if (!field) return { redirect: rowPath };
	const canonical = [...rowPath, { kind: 'field', id: field.id }];
	if (rest.length > 3) return { redirect: canonical };
	return { path: canonical, display: displayOf({ nodeId, rowId: row.id, fieldId: field.id, tab: 'cell' }) };
}

// the display of a path, following redirects until the path is canonical:
// the built-in redirects of pathResolveStep, then the store's own rules
// (redirectRuleList: (display, path, store) => a path to go to instead, or
// null), applied in order until none fires. a chain that does not settle
// ends at the root, so a wrong rule cannot hang the editor
export function pathResolve(pathInput, store, ruleList = []) {
	let path = pathInput ?? [];
	for (let hop = 0; hop < pathHopMax; hop++) {
		const step = pathResolveStep(path, store);
		if (step.redirect) { path = step.redirect; continue; }
		const redirect = ruleList.map(rule => rule(step.display, step.path, store)).find(Boolean);
		if (redirect && !pathEquals(redirect, step.path)) { path = redirect; continue; }
		return step;
	}
	return { path: [], display: null };
}

// the path a tab leads to from a display: the subject the display has for
// that tab, or the tab's list. null when the tab has no subject at all
export function tabPathGet(display, tab) {
	if (!display || display.principal === 'selection') return null;
	if (display.principal === 'connection') return tab === 'line' ? [{ kind: 'connection', id: display.connectionId }] : null;
	const node = { kind: 'node', id: display.nodeId };
	switch (tab) {
		case 'table': return [node];
		case 'row': return display.rowId ? [node, { kind: 'rows' }, { kind: 'row', id: display.rowId }] : [node, { kind: 'rows' }];
		case 'column': return display.fieldId ? [node, { kind: 'fields' }, { kind: 'field', id: display.fieldId }] : [node, { kind: 'fields' }];
		case 'cell': return display.rowId && display.fieldId ? [node, { kind: 'rows' }, { kind: 'row', id: display.rowId }, { kind: 'field', id: display.fieldId }] : null;
		case 'line': return display.connectionId ? [node, { kind: 'lines' }, { kind: 'line', id: display.connectionId }] : [node, { kind: 'lines' }];
		case 'handle': return display.handleId ? [node, { kind: 'handles' }, { kind: 'handle', id: display.handleId }] : [node, { kind: 'handles' }];
		default: return null;
	}
}

// the path of a selection in the terms the cards report (a node with one
// of its rows, fields, cells, properties, or lines)
export function selectionPathBuild(nodeId, { rowId = null, fieldId = null, connectionId = null, propId = null } = {}) {
	if (!nodeId) return [];
	const node = { kind: 'node', id: nodeId };
	if (connectionId) return [node, { kind: 'lines' }, { kind: 'line', id: connectionId }];
	if (rowId && fieldId) return [node, { kind: 'rows' }, { kind: 'row', id: rowId }, { kind: 'field', id: fieldId }];
	if (rowId) return [node, { kind: 'rows' }, { kind: 'row', id: rowId }];
	if (fieldId) return [node, { kind: 'fields' }, { kind: 'field', id: fieldId }];
	if (propId) return [node, { kind: 'prop', id: propId }];
	return [node];
}

// the labels of a canonical path, for the path bar: one per segment
export function pathLabelListGet(path, store) {
	const node = segmentIs(path[0], 'node') ? store.nodeGet(path[0].id) : undefined;
	const schema = node ? cardSchemaGet(node, store.registry) : null;
	return path.map(segment => {
		switch (segment.kind) {
			// a group without a name: the word every unnamed group is shown with (GroupCard.jsx)
			case 'node': return String(node?.data?.name || node?.data?.label || (store.nodeIsGroup?.(segment.id) ? 'Group' : segment.id));
			case 'connection': { const connection = store.connectionGet(segment.id); return String(connection?.label?.text || segment.id); }
			case 'selection': return `${segment.keyList?.length ?? 0} selected`;
			case 'prop': return String(nodePropertyListGet(node, store.registry).find(item => item.id === segment.id)?.label ?? segment.id);
			case 'rows': return schema?.labelRowPlural ?? 'Rows';
			case 'fields': return schema?.labelFieldPlural ?? 'Columns';
			case 'lines': return 'Lines';
			case 'row': return rowNameGet(node ? store.rowGet(node.id, segment.id) : undefined, schema) || String(segment.id);
			case 'field': return String(schema?.fieldList.find(field => field.id === segment.id)?.label ?? segment.id);
			case 'line': { const connection = store.connectionGet(segment.id); return String(connection?.label?.text || segment.id); }
			case 'views': return 'Views';
			case 'view': return String((node?.data?.viewList ?? []).find(item => item.id === segment.id)?.label ?? segment.id);
			case 'rowDisplay': return 'Shown when reading';
			case 'rowBreak': return 'Row break';
			case 'anchors': return 'Anchors';
			case 'anchor': return String(segment.id);
			case 'handles': return 'Handles';
			case 'handle': return String(segment.id);
			default: return String(segment.kind);
		}
	});
}

// ---------- the text form ----------
//
//   node(id=customer) > rows > row(id=name) > field(id=type)
//   node(id=customer) > columns > index=1          the second column of a Dataverse table
//   node(id=customer) > columns > name=Account     by its name
//   node(id=customer) > columns > all              the list (all is dropped)
//   connection(id=order-customer)
//   selection(node:customer, node:order)           many things at once (their keys)
//
// a bare key=value is an item of the collection before it (kind 'item'):
// the resolution reads it as a row, a field or a line by its place

export function pathFormat(path) {
	return (path ?? []).map(segment => {
		if (segment.kind === 'selection') return `selection(${(segment.keyList ?? []).join(', ')})`;
		const key = ['id', 'index', 'name'].find(name => segment[name] !== undefined);
		return key === undefined ? segment.kind : `${segment.kind}(${key}=${segment[key]})`;
	}).join(' > ');
}

export function pathParse(text) {
	const parts = String(text ?? '').split(/\s*[>/]\s*/).map(part => part.trim()).filter(Boolean);
	const path = [];
	let implied = null;
	for (const part of parts) {
		if (part.toLowerCase() === 'all') continue;
		const call = /^([a-z]+)\((.*)\)$/i.exec(part);
		let kind;
		let argument = '';
		if (call) { kind = call[1].toLowerCase(); argument = call[2]; }
		else if (part.includes('=')) { kind = implied; argument = part; }
		else kind = part.toLowerCase();
		if (!kind) throw new Error(`"${part}": a key=value needs a collection before it.`);
		if (kind === 'selection') {
			path.push({ kind, keyList: argument.split(',').map(item => item.trim()).filter(Boolean) });
			implied = null;
			continue;
		}
		const segment = { kind };
		for (const pair of argument.split(',').map(item => item.trim()).filter(Boolean)) {
			const [key, ...valueParts] = pair.split('=');
			const value = valueParts.join('=').trim();
			if (!['id', 'index', 'name'].includes(key.trim())) throw new Error(`"${part}": unknown key "${key}".`);
			segment[key.trim()] = key.trim() === 'index' ? Number(value) : value;
		}
		path.push(segment);
		implied = kind === 'node' || kind === 'connection' ? null : 'item';
	}
	return path;
}
