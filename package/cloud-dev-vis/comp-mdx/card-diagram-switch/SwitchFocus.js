// The focuses of a scene (card-diagram-flexible-switch.md#focus): parts of a scene a reader is taken through, one at a
// time, each explained. A panel over the canvas lists them; one chosen is framed in red, a card of its explanation stands
// beside the frame, joined to it by a line, and the camera shows the two. Nothing of it is a node of the diagram: the
// frame, the line and the card are drawn over the canvas by the layer (SwitchFocusLayer.jsx), the same in every scene.
//
//   focusList   of a scene, or of a view of it: [{ id, label, nodeIdList, padding?, title?, text?, rowList?, side?, at?, width? }]
//     id          unique in the scene (or the view)
//     label       its words in the panel (its title in the card, without one)
//     nodeIdList  what the frame surrounds: the boxes of these nodes, together
//     padding     between the boxes and the frame (12 by default)
//     title, text the explanation: a title, and words (an empty line between paragraphs)
//     rowList     facts in two columns under the words: [{ label, text }] (what a table keeps: a key, what its rows hold)
//     rowHead     the heads of the two columns: [label, text] (none by default)
//     side        where the card stands from the frame: right (the default), left, top, bottom
//     at          { x, y }: exactly where the card's corner stands, in the scene, in place of side
//     width       of the card (360 by default)
//
// Any text of it may be written in several languages (SwitchLanguage.js).

export const SWITCH_FOCUS_SIDE_LIST = ['right', 'left', 'top', 'bottom'];
export const SWITCH_FOCUS_PADDING = 12;
export const SWITCH_FOCUS_GAP = 56;
export const SWITCH_FOCUS_CARD_WIDTH = 360;
// the height of a card before it is measured
export const SWITCH_FOCUS_CARD_HEIGHT = 180;
// what the panel keeps of the width of the viewport, at its right, when a scene has focuses
export const SWITCH_FOCUS_PANEL_RESERVE = 244;
// a viewport narrower than this keeps its width for the scene: the panel stands over it
export const SWITCH_FOCUS_PANEL_RESERVE_FROM = 720;

// the box of boxes together
const rectUnion = (rectList) => {
	if (!rectList.length) return null;
	const left = Math.min(...rectList.map((rect) => rect.x));
	const top = Math.min(...rectList.map((rect) => rect.y));
	return { x: left, y: top, width: Math.max(...rectList.map((rect) => rect.x + rect.width)) - left, height: Math.max(...rectList.map((rect) => rect.y + rect.height)) - top };
};

const isMapping = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const textIs = (value) => value === undefined || typeof value === 'string' || isMapping(value);

// a focusList read (its texts may still be in several languages); throws with what is wrong. where: the scene, for the
// message
export function switchFocusListRead(value, where) {
	if (value === undefined) return undefined;
	if (!Array.isArray(value)) throw new Error(`The focusList of ${where} is a list: [{ id, label, nodeIdList, text }].`);
	const idSet = new Set();
	return value.map((focus) => {
		if (!isMapping(focus)) throw new Error(`A focus of ${where} is a mapping: { id, label, nodeIdList, text }.`);
		const id = typeof focus.id === 'string' ? focus.id.trim() : '';
		if (!id) throw new Error(`A focus of ${where} needs an id.`);
		if (idSet.has(id)) throw new Error(`The focus ${id} of ${where} is written twice.`);
		idSet.add(id);
		if (!Array.isArray(focus.nodeIdList) || !focus.nodeIdList.length || !focus.nodeIdList.every((nodeId) => typeof nodeId === 'string' && nodeId)) throw new Error(`The focus ${id} of ${where} needs nodeIdList: the nodes its frame surrounds.`);
		for (const key of ['label', 'title', 'text']) if (!textIs(focus[key])) throw new Error(`The ${key} of the focus ${id} of ${where} is a text.`);
		if (focus.side !== undefined && !SWITCH_FOCUS_SIDE_LIST.includes(focus.side)) throw new Error(`The side of the focus ${id} of ${where} is one of ${SWITCH_FOCUS_SIDE_LIST.join(', ')}.`);
		if (focus.at !== undefined && !(isMapping(focus.at) && Number.isFinite(focus.at.x) && Number.isFinite(focus.at.y))) throw new Error(`The at of the focus ${id} of ${where} is a point: { x, y }.`);
		for (const key of ['padding', 'width']) if (focus[key] !== undefined && !(Number.isFinite(focus[key]) && focus[key] >= 0)) throw new Error(`The ${key} of the focus ${id} of ${where} is a number.`);
		if (focus.rowList !== undefined && !(Array.isArray(focus.rowList) && focus.rowList.every((row) => isMapping(row) && textIs(row.label) && textIs(row.text)))) throw new Error(`The rowList of the focus ${id} of ${where} is a list of { label, text }.`);
		if (focus.rowHead !== undefined && !(Array.isArray(focus.rowHead) && focus.rowHead.length === 2 && focus.rowHead.every(textIs))) throw new Error(`The rowHead of the focus ${id} of ${where} is the heads of the two columns: [label, text].`);
		return focus;
	});
}

// the frame of a focus: the boxes of its nodes together, and its padding around them. rectOf(nodeId) answers the box of a
// node of the scene, or null; missingList: the nodes the scene does not have
export function switchFocusFrameOf(focus, rectOf) {
	const missingList = [];
	const rectList = [];
	for (const nodeId of focus.nodeIdList) {
		const rect = rectOf(nodeId);
		if (rect) rectList.push(rect);
		else missingList.push(nodeId);
	}
	const union = rectUnion(rectList);
	if (!union) return { frame: null, missingList };
	const padding = focus.padding ?? SWITCH_FOCUS_PADDING;
	return { frame: { x: union.x - padding, y: union.y - padding, width: union.width + 2 * padding, height: union.height + 2 * padding }, missingList };
}

// where the card of a focus stands, beside its frame: on its side, its edge facing the frame at the gap, aligned with the
// frame's start (its top beside it, its left above or under it); at: exactly there
export function switchFocusCardOf(focus, frame, height = SWITCH_FOCUS_CARD_HEIGHT) {
	const width = focus.width ?? SWITCH_FOCUS_CARD_WIDTH;
	if (focus.at) return { x: focus.at.x, y: focus.at.y, width, height };
	const side = focus.side ?? 'right';
	if (side === 'right') return { x: frame.x + frame.width + SWITCH_FOCUS_GAP, y: frame.y, width, height };
	if (side === 'left') return { x: frame.x - SWITCH_FOCUS_GAP - width, y: frame.y, width, height };
	if (side === 'top') return { x: frame.x, y: frame.y - SWITCH_FOCUS_GAP - height, width, height };
	return { x: frame.x, y: frame.y + frame.height + SWITCH_FOCUS_GAP, width, height };
}

// the middle of where two spans meet, or the end of the first nearest to the second
const spanMeet = (startA, endA, startB, endB) => {
	const start = Math.max(startA, startB);
	const end = Math.min(endA, endB);
	if (start <= end) return [(start + end) / 2, (start + end) / 2];
	return startB > endA ? [endA - Math.min(16, (endA - startA) / 2), startB + Math.min(16, (endB - startB) / 2)] : [startA + Math.min(16, (endA - startA) / 2), endB - Math.min(16, (endB - startB) / 2)];
};

// the line from a frame to its card: from the side of the frame facing the card to the side of the card facing the frame,
// straight where the two face each other over a common span. { from: { x, y }, to: { x, y } }, or null where they overlap
export function switchFocusLineOf(frame, card) {
	const isRight = card.x >= frame.x + frame.width;
	const isLeft = card.x + card.width <= frame.x;
	const isBelow = card.y >= frame.y + frame.height;
	const isAbove = card.y + card.height <= frame.y;
	if (isRight || isLeft) {
		const [yFrom, yTo] = spanMeet(frame.y, frame.y + frame.height, card.y, card.y + card.height);
		return { from: { x: isRight ? frame.x + frame.width : frame.x, y: yFrom }, to: { x: isRight ? card.x : card.x + card.width, y: yTo } };
	}
	if (isBelow || isAbove) {
		const [xFrom, xTo] = spanMeet(frame.x, frame.x + frame.width, card.x, card.x + card.width);
		return { from: { x: xFrom, y: isBelow ? frame.y + frame.height : frame.y }, to: { x: xTo, y: isBelow ? card.y : card.y + card.height } };
	}
	return null;
}

// the paragraphs of the words of a card: an empty line between two
export const switchFocusParagraphListOf = (text) => String(text ?? '').split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);

// the words of the panel, in the language the scene is read in (the words of the document are its own)
const PANEL_WORDS_BY_LANGUAGE = {
	en: { heading: 'Parts of this picture', none: 'Whole picture', fold: 'Hide the list', open: 'Show the list', follow: 'Move the view to the part chosen', missing: 'Not found in this picture:' },
	jp: { heading: 'この図の各部分', none: '全体', fold: '一覧を隠す', open: '一覧を表示', follow: '選んだ部分に表示を移動する', missing: 'この図に見つからない部分：' },
};
PANEL_WORDS_BY_LANGUAGE.ja = PANEL_WORDS_BY_LANGUAGE.jp;
export const switchFocusWordsOf = (language) => PANEL_WORDS_BY_LANGUAGE[language] ?? PANEL_WORDS_BY_LANGUAGE.en;
