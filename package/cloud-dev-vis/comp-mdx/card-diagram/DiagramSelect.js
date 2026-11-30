// What may be selected in a diagram, how many things at once, and by which gesture
// (card-diagram-impl.md#selecting); the box dragged over the empty canvas and what it takes; the
// arranging of what is selected (align, distribute). Pure: the editor (DiagramVisualEdit.jsx), the
// canvas (CardDiagram.jsx), the store (DiagramEditStore.js), the normalization of the data
// (DiagramERData.js) and the trees of the panel read it.
//
//   key        a thing of the diagram, as DiagramDepth.js keys it: `node:<id>`, `connection:<id>`.
//              What is selected is a list of keys (the path root `selection`, DiagramEditPath.js)
//   gesture    how a thing is reached:
//                click    a click on it: it alone becomes the selection
//                toggle   Shift or Ctrl/⌘ + click on the canvas, Ctrl/⌘ + click in a tree: in or out
//                range    Shift + click (or Shift + ↑ ↓) in a tree: the rows from the last one clicked
//                box      the box dragged from the empty canvas, and Ctrl/⌘ + A (all at once)
//
// Two things, kept apart:
//
// **What may be selected** is a property of the diagram, data of one grammar wherever it is written:
// `select` of the diagram (its YAML), and `config.selectPolicy` of a host over it. Layers, each over the
// one before: the framework's default, the diagram's, the host's (diagramSelectPolicyOf).
//
//   select: many                      a word: none (nothing is selected), one (one at a time), many
//   select:
//     count: 5                        none | one | many | a whole number: the most things at once
//     node: all                       the gestures that select a node: all | none | a gesture | a list
//     line: click                     the same for a line
//     type:                           a node type of the registry: its own gestures, over node's
//       color-block: none
//
// A thing no gesture of many reaches (toggle, range, box) is never one of many: it is selected alone,
// by a click. With one at a time no gesture of many acts, with none no gesture selects anything: a
// value typed in place on a card is still typed (typing is not selecting).
//
// **How the pointer works on the empty canvas** is the habit of whoever edits, never a property of a
// diagram: keys of the component config of every diagram component, each a choice in the settings
// (diagramCanvasPointerDefineList, read by diagramCanvasPointerOf(config.compConfig)):
//
//   DiagramCanvasDrag        pan | box            a drag from the empty canvas (pan, the default)
//   DiagramBoxLeftToRight    inside | touching    what a box dragged from left to right takes (inside)
//   DiagramBoxRightToLeft    inside | touching    what a box dragged from right to left takes (touching)
//
// Whatever a plain drag does, the other is a key away, the same keys either way: Shift + drag draws a
// box, Space + drag (or the middle button) moves the camera. Ctrl/⌘ held as a box starts adds to what
// is selected. A box is drawn only where it can take something (selectBoxIsAllowed); else the drag
// moves the camera.

export const SELECT_GESTURE_LIST = ['click', 'toggle', 'range', 'box'];
export const SELECT_GESTURE_MANY_LIST = ['toggle', 'range', 'box'];
export const SELECT_KIND_LIST = ['node', 'line'];
export const SELECT_COUNT_WORD_LIST = ['none', 'one', 'many'];
const SELECT_KEY_LIST = ['count', 'node', 'line', 'type'];

// ---------- the pointer on the empty canvas (the component config of every diagram component) ----------

// a drag from the empty canvas: the camera moved, or a box of selection drawn
export const CANVAS_DRAG_LIST = ['pan', 'box'];
// what a box takes: what lies inside it whole, or what it touches. By default the convention of CAD
// programs (window and crossing selection): inside from left to right, touching from right to left;
// drawn differently so the author sees which one is going on (a solid frame, a dashed one)
export const BOX_SELECT_MODE_LIST = ['inside', 'touching'];
export const BOX_SELECT_MODE_LABEL = { inside: 'Inside the box', touching: 'Touching the box' };

export const diagramCanvasPointerDefault = Object.freeze({ drag: 'pan', boxLeftToRight: 'inside', boxRightToLeft: 'touching' });

// the keys, as a diagram component declares them (card-diagram-comp.js: configDefineList)
export const diagramCanvasPointerDefineList = [
	{
		key: 'DiagramCanvasDrag', type: 'enum', valueList: CANVAS_DRAG_LIST, valueDefault: diagramCanvasPointerDefault.drag, isUserSettable: true,
		description: 'A drag from the empty canvas while editing a diagram: pan moves the camera, box draws a box of selection. The other is a key away either way: Shift + drag draws a box, Space + drag (or the middle button) moves the camera.',
	},
	{
		key: 'DiagramBoxLeftToRight', type: 'enum', valueList: BOX_SELECT_MODE_LIST, valueDefault: diagramCanvasPointerDefault.boxLeftToRight, isUserSettable: true,
		description: 'What a box of selection dragged from left to right takes: inside, what lies inside it whole; touching, what it touches.',
	},
	{
		key: 'DiagramBoxRightToLeft', type: 'enum', valueList: BOX_SELECT_MODE_LIST, valueDefault: diagramCanvasPointerDefault.boxRightToLeft, isUserSettable: true,
		description: 'What a box of selection dragged from right to left takes: inside, what lies inside it whole; touching, what it touches.',
	},
];

// the pointer of an editor, from its component config (a value it does not know reads as the default)
export function diagramCanvasPointerOf(compConfig) {
	const valueOf = (key, list, valueDefault) => (list.includes(compConfig?.[key]) ? compConfig[key] : valueDefault);
	return {
		drag: valueOf('DiagramCanvasDrag', CANVAS_DRAG_LIST, diagramCanvasPointerDefault.drag),
		boxLeftToRight: valueOf('DiagramBoxLeftToRight', BOX_SELECT_MODE_LIST, diagramCanvasPointerDefault.boxLeftToRight),
		boxRightToLeft: valueOf('DiagramBoxRightToLeft', BOX_SELECT_MODE_LIST, diagramCanvasPointerDefault.boxRightToLeft),
	};
}

// ---------- what may be selected ----------

const gestureMapOf = gestureList => Object.fromEntries(SELECT_GESTURE_LIST.map(gesture => [gesture, gestureList.includes(gesture)]));

// the rule as the editor reads it:
//   countMax     0, 1, a number, or Infinity
//   byKind       { node: { click, toggle, range, box }, line: {...} }
//   byType       { <node type>: { click, toggle, range, box } }: over byKind.node for nodes of that type
export const diagramSelectPolicyDefault = Object.freeze({
	countMax: Infinity,
	byKind: Object.freeze({
		node: Object.freeze(gestureMapOf(SELECT_GESTURE_LIST)),
		// a line is selected by a click on it alone, for now: never one of many
		line: Object.freeze(gestureMapOf(['click'])),
	}),
	byType: Object.freeze({}),
});

// ---------- the data (select of a diagram, config.selectPolicy of a host) ----------

// the gestures a value of the data says: all | none | a gesture | a list of gestures
function gestureListOf(value, where) {
	if (value === 'all') return [...SELECT_GESTURE_LIST];
	if (value === 'none' || value === false) return [];
	const list = typeof value === 'string' ? [value] : value;
	if (!Array.isArray(list)) throw new Error(`${where} is all, none, a gesture or a list of gestures (${SELECT_GESTURE_LIST.join(', ')}).`);
	for (const gesture of list) if (!SELECT_GESTURE_LIST.includes(gesture)) throw new Error(`${where}: unknown gesture "${gesture}" (one of ${SELECT_GESTURE_LIST.join(', ')}).`);
	return SELECT_GESTURE_LIST.filter(gesture => list.includes(gesture));
}

// the data of a rule checked and made regular ({ count?, node?, line?, type? },
// gestures as lists), or an error naming what is wrong. typeList: the node types the diagram knows
// (a type it does not know is refused); absent, any. undefined and null are no rule ({})
export function selectDataNormalize(value, { where = 'select', typeList = null } = {}) {
	if (value === undefined || value === null) return {};
	if (typeof value === 'string') {
		if (!SELECT_COUNT_WORD_LIST.includes(value)) throw new Error(`${where} is one of ${SELECT_COUNT_WORD_LIST.join(', ')}, or a map (${SELECT_KEY_LIST.join(', ')}).`);
		return { count: value };
	}
	if (typeof value !== 'object' || Array.isArray(value)) throw new Error(`${where} is one of ${SELECT_COUNT_WORD_LIST.join(', ')}, or a map (${SELECT_KEY_LIST.join(', ')}).`);
	for (const key of Object.keys(value)) {
		if (['emptyDrag', 'box', 'drag'].includes(key)) throw new Error(`${where}.${key} is not read: how a drag works on the canvas is the habit of whoever edits, the settings DiagramCanvasDrag, DiagramBoxLeftToRight and DiagramBoxRightToLeft.`);
		if (!SELECT_KEY_LIST.includes(key)) throw new Error(`${where}.${key} is not read (${where} says ${SELECT_KEY_LIST.join(', ')}).`);
	}
	const layer = {};
	if (value.count !== undefined) {
		const count = value.count;
		if (!SELECT_COUNT_WORD_LIST.includes(count) && !(Number.isInteger(count) && count >= 0)) throw new Error(`${where}.count is none, one, many, or a whole number (the most at once).`);
		layer.count = count;
	}
	for (const kind of SELECT_KIND_LIST) if (value[kind] !== undefined) layer[kind] = gestureListOf(value[kind], `${where}.${kind}`);
	if (value.type !== undefined) {
		if (!value.type || typeof value.type !== 'object' || Array.isArray(value.type)) throw new Error(`${where}.type is a map of node types to their gestures.`);
		layer.type = {};
		for (const [type, gestures] of Object.entries(value.type)) {
			if (typeList && !typeList.includes(type)) throw new Error(`${where}.type: unknown node type "${type}" (this diagram knows: ${typeList.join(', ') || 'none'}).`);
			layer.type[type] = gestureListOf(gestures, `${where}.type.${type}`);
		}
	}
	return layer;
}

// a regular layer written back as short as it says: a word for a count alone, a word for none and
// all, a gesture alone without its list; undefined for nothing (the key goes)
export function selectDataCompact(layer) {
	const value = {};
	if (layer.count !== undefined) value.count = layer.count;
	const gesturesOf = list => (list.length === 0 ? 'none' : list.length === SELECT_GESTURE_LIST.length ? 'all' : list.length === 1 ? list[0] : [...list]);
	for (const kind of SELECT_KIND_LIST) if (layer[kind]) value[kind] = gesturesOf(layer[kind]);
	if (layer.type && Object.keys(layer.type).length) value.type = Object.fromEntries(Object.entries(layer.type).map(([type, list]) => [type, gesturesOf(list)]));
	const keyList = Object.keys(value);
	if (!keyList.length) return undefined;
	if (keyList.length === 1 && typeof value.count === 'string') return value.count;
	return value;
}

const countMaxOf = count => (count === 'none' ? 0 : count === 'one' ? 1 : count === 'many' ? Infinity : count);

// the rule of an editor: the default, then each layer over it in order (the diagram's select, the
// host's config.selectPolicy), each regular (selectDataNormalize) or raw data, which is made so
export function diagramSelectPolicyOf(layerList = []) {
	let policy = { ...diagramSelectPolicyDefault, byKind: { ...diagramSelectPolicyDefault.byKind }, byType: {} };
	for (const raw of layerList) {
		if (raw === undefined || raw === null) continue;
		const layer = selectDataNormalize(raw);
		if (layer.count !== undefined) policy.countMax = countMaxOf(layer.count);
		for (const kind of SELECT_KIND_LIST) if (layer[kind]) policy.byKind[kind] = gestureMapOf(layer[kind]);
		for (const [type, list] of Object.entries(layer.type ?? {})) policy.byType[type] = gestureMapOf(list);
		policy = { ...policy };
	}
	return policy;
}

// ---------- keys ----------

export const selectKeyOfNode = nodeId => `node:${nodeId}`;
export const selectKeyOfConnection = connectionId => `connection:${connectionId}`;
export const selectKeyOfTarget = target => (target?.connectionId !== undefined && target?.connectionId !== null && !target?.nodeId ? selectKeyOfConnection(target.connectionId) : selectKeyOfNode(target?.nodeId));

// { kind: node, nodeId } | { kind: line, connectionId } | null for a key of no known kind
export function selectTargetOfKey(key) {
	const text = String(key ?? '');
	if (text.startsWith('node:')) return { kind: 'node', nodeId: text.slice('node:'.length) };
	if (text.startsWith('connection:')) return { kind: 'line', connectionId: text.slice('connection:'.length) };
	return null;
}

// the kind of thing a key names, as the rule names it: node, line
export const selectKindOfKey = key => selectTargetOfKey(key)?.kind ?? null;

// whether a gesture may select the thing a key names. typeOf(key): the type of a node (its kind in
// the registry), for a rule of its type
export function selectGestureIsAllowed(policy, key, gesture, typeOf = null) {
	const rule = policy ?? diagramSelectPolicyDefault;
	if (rule.countMax < 1 || (gesture !== 'click' && rule.countMax < 2)) return false;
	const kind = selectKindOfKey(key);
	if (!kind) return false;
	const type = kind === 'node' ? typeOf?.(key) : null;
	const gestureMap = (type && rule.byType[type]) || rule.byKind[kind];
	return Boolean(gestureMap?.[gesture]);
}

// whether the thing may be one of many (a gesture of many reaches it)
export function selectManyIsAllowed(policy, key, typeOf = null) {
	return SELECT_GESTURE_MANY_LIST.some(gesture => selectGestureIsAllowed(policy, key, gesture, typeOf));
}

// whether a box of selection can take anything: many at once, and some kind (or type) a box reaches
export function selectBoxIsAllowed(policy) {
	const rule = policy ?? diagramSelectPolicyDefault;
	return rule.countMax >= 2 && [...Object.values(rule.byKind), ...Object.values(rule.byType)].some(gestureMap => gestureMap.box);
}

// why a gesture does not select a thing, in the words of the editor ('' when it does)
export function selectRefuseReasonGet(policy, key, gesture, typeOf = null) {
	if (selectGestureIsAllowed(policy, key, gesture, typeOf)) return '';
	const rule = policy ?? diagramSelectPolicyDefault;
	if (rule.countMax < 1) return 'Nothing is selected in this diagram.';
	if (gesture !== 'click' && rule.countMax < 2) return 'One thing is selected at a time in this diagram: click it alone.';
	const kind = selectKindOfKey(key);
	const word = kind === 'line' ? 'A line' : kind === 'node' ? 'This node' : 'It';
	return selectGestureIsAllowed(policy, key, 'click', typeOf) ? `${word} is selected by a click on it alone, never with other things.` : `${word} is not selected in this diagram.`;
}

// why no more can join what is selected ('' while there is room)
export function selectCountReasonGet(policy, count) {
	const rule = policy ?? diagramSelectPolicyDefault;
	return count >= rule.countMax ? `At most ${rule.countMax} ${rule.countMax === 1 ? 'thing is' : 'things are'} selected at once in this diagram.` : '';
}

// ---------- the list of what is selected ----------

const keyListUnique = keyList => [...new Set(keyList.map(String))];

// a key put in or taken out of the list; the things that may not be one of many leave it when it
// becomes a list of many (a line selected alone, then a card Shift-clicked: the card alone)
export function selectKeyListToggle(policy, keyList, key, typeOf = null) {
	const list = keyListUnique(keyList ?? []);
	if (list.includes(key)) return list.filter(item => item !== key);
	return selectKeyListManyOf(policy, [...list, key], typeOf);
}

// a list as the rule lets it be: of several, only what may be one of many, at most as many as the
// rule says (the first ones); where one at a time, the last one; where none, nothing
export function selectKeyListManyOf(policy, keyList, typeOf = null) {
	const rule = policy ?? diagramSelectPolicyDefault;
	const list = keyListUnique(keyList ?? []);
	if (rule.countMax < 1) return [];
	if (list.length < 2) return list;
	if (rule.countMax < 2) return list.slice(-1);
	const manyList = list.filter(key => selectManyIsAllowed(rule, key, typeOf));
	return manyList.slice(0, rule.countMax);
}

// ---------- the box ----------

// the box between where a drag started and where the pointer is ({ x, y } each, in units of the
// canvas), and which mode it is in by the way it was dragged (pointer: diagramCanvasPointerOf)
export function boxSelectOf(start, end, pointer = diagramCanvasPointerDefault) {
	const isLeftToRight = end.x >= start.x;
	const mode = isLeftToRight ? pointer.boxLeftToRight : pointer.boxRightToLeft;
	return {
		mode: BOX_SELECT_MODE_LIST.includes(mode) ? mode : 'inside',
		x: Math.min(start.x, end.x),
		y: Math.min(start.y, end.y),
		width: Math.abs(end.x - start.x),
		height: Math.abs(end.y - start.y),
	};
}

const rectRight = rect => rect.x + rect.width;
const rectBottom = rect => rect.y + rect.height;
const pointIsInRect = (point, rect) => point.x >= rect.x && point.x <= rectRight(rect) && point.y >= rect.y && point.y <= rectBottom(rect);

// whether the box takes a thing of a box ({ x, y, width, height }): inside it whole, or touching it
// at all
export function boxSelectHitsRect(box, rect) {
	if (!rect || !(rect.width >= 0) || !(rect.height >= 0)) return false;
	if (box.mode === 'touching') return rect.x <= rectRight(box) && rectRight(rect) >= box.x && rect.y <= rectBottom(box) && rectBottom(rect) >= box.y;
	return rect.x >= box.x && rectRight(rect) <= rectRight(box) && rect.y >= box.y && rectBottom(rect) <= rectBottom(box);
}

// whether a segment crosses a rectangle (or lies in it)
function segmentHitsRect(a, b, rect) {
	if (pointIsInRect(a, rect) || pointIsInRect(b, rect)) return true;
	const corners = [{ x: rect.x, y: rect.y }, { x: rectRight(rect), y: rect.y }, { x: rectRight(rect), y: rectBottom(rect) }, { x: rect.x, y: rectBottom(rect) }];
	return corners.some((corner, index) => segmentsCross(a, b, corner, corners[(index + 1) % 4]));
}

function segmentsCross(a, b, c, d) {
	const cross = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
	const d1 = cross(c, d, a);
	const d2 = cross(c, d, b);
	const d3 = cross(a, b, c);
	const d4 = cross(a, b, d);
	if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
	const onSegment = (p, q, r) => Math.min(p.x, q.x) <= r.x && r.x <= Math.max(p.x, q.x) && Math.min(p.y, q.y) <= r.y && r.y <= Math.max(p.y, q.y);
	return (d1 === 0 && onSegment(c, d, a)) || (d2 === 0 && onSegment(c, d, b)) || (d3 === 0 && onSegment(a, b, c)) || (d4 === 0 && onSegment(a, b, d));
}

// whether the box takes a line drawn through points: every point inside it, or a segment touching it
export function boxSelectHitsPolyline(box, pointList) {
	if (!pointList?.length) return false;
	if (box.mode !== 'touching') return pointList.every(point => pointIsInRect(point, box));
	if (pointList.length === 1) return pointIsInRect(pointList[0], box);
	for (let index = 1; index < pointList.length; index++) if (segmentHitsRect(pointList[index - 1], pointList[index], box)) return true;
	return false;
}

// the keys a box takes among the things of a canvas: candidateList [{ key, rect } | { key, pointList }],
// those the rule lets a box take (typeOf: the type of a node, for a rule of its type)
export function boxSelectKeyListOf(box, candidateList, policy = diagramSelectPolicyDefault, typeOf = null) {
	return candidateList.filter(candidate => selectGestureIsAllowed(policy, candidate.key, 'box', typeOf)
		&& (candidate.pointList ? boxSelectHitsPolyline(box, candidate.pointList) : boxSelectHitsRect(box, candidate.rect)))
		.map(candidate => candidate.key);
}

// ---------- arranging what is selected ----------

// the ways things are lined up: by an edge or a middle of their boxes, or spread with equal gaps
export const ALIGN_LIST = ['left', 'center', 'right', 'top', 'middle', 'bottom'];
export const DISTRIBUTE_LIST = ['horizontal', 'vertical'];
export const ALIGN_LABEL = { left: 'Left edges', center: 'Centers', right: 'Right edges', top: 'Top edges', middle: 'Middles', bottom: 'Bottom edges' };
export const DISTRIBUTE_LABEL = { horizontal: 'Spread across', vertical: 'Spread down' };
export const DISTRIBUTE_COUNT_MIN = 3;

// where each box goes to line them up: [{ id, x, y }] of those that move. boxList [{ id, x, y, width,
// height }]: their boxes as drawn. Left, center, right line them up by the first, the middle or the
// last of the boxes together, as drawing programs do
export function alignPlanOf(boxList, how) {
	if (boxList.length < 2 || !ALIGN_LIST.includes(how)) return [];
	const left = Math.min(...boxList.map(box => box.x));
	const right = Math.max(...boxList.map(rectRight));
	const top = Math.min(...boxList.map(box => box.y));
	const bottom = Math.max(...boxList.map(rectBottom));
	const placeOf = (box) => {
		switch (how) {
			case 'left': return { x: left, y: box.y };
			case 'center': return { x: (left + right) / 2 - box.width / 2, y: box.y };
			case 'right': return { x: right - box.width, y: box.y };
			case 'top': return { x: box.x, y: top };
			case 'middle': return { x: box.x, y: (top + bottom) / 2 - box.height / 2 };
			default: return { x: box.x, y: bottom - box.height };
		}
	};
	return planOf(boxList, placeOf);
}

// where each box goes to spread them with equal gaps between them, the first and the last staying
// where they are (in their order along the axis)
export function distributePlanOf(boxList, how) {
	if (boxList.length < DISTRIBUTE_COUNT_MIN || !DISTRIBUTE_LIST.includes(how)) return [];
	const axis = how === 'horizontal' ? 'x' : 'y';
	const size = how === 'horizontal' ? 'width' : 'height';
	const sortedList = [...boxList].sort((a, b) => a[axis] - b[axis] || String(a.id).localeCompare(String(b.id)));
	const first = sortedList[0];
	const last = sortedList[sortedList.length - 1];
	const span = last[axis] + last[size] - first[axis];
	const gap = (span - sortedList.reduce((sum, box) => sum + box[size], 0)) / (sortedList.length - 1);
	const placeById = new Map();
	let at = first[axis];
	for (const box of sortedList) {
		placeById.set(box.id, { ...box, [axis]: at });
		at += box[size] + gap;
	}
	return planOf(boxList, box => placeById.get(box.id));
}

function planOf(boxList, placeOf) {
	return boxList.map((box) => {
		const place = placeOf(box);
		return { id: box.id, x: Math.round(place.x), y: Math.round(place.y), isMoved: Math.round(place.x) !== Math.round(box.x) || Math.round(place.y) !== Math.round(box.y) };
	}).filter(item => item.isMoved).map(({ id, x, y }) => ({ id, x, y }));
}

// why lining up or spreading what is selected has nothing to do ('' when it may)
export function arrangeReasonGet(boxList, kind) {
	if (kind === 'distribute' && boxList.length < DISTRIBUTE_COUNT_MIN) return `Spreading takes at least ${DISTRIBUTE_COUNT_MIN} things whose place is written.`;
	if (boxList.length < 2) return 'Lining up takes at least 2 things whose place is written.';
	return '';
}
