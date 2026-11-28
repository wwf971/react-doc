import { CARD_FOOTER_ANCHOR } from './TableCardSchema.js';

// The node handles of a node as the editor changes them (card-diagram-impl.md#the-handles-of-a-node):
// where a line attaches to it, each standing on an anchor of the node (a part of it: its body, its
// title line, a row, its footer) at a side and a place along that side. Pure: no store, no React.
// The store writes them (DiagramEditStore: handleAdd, handleAnchorSet, handleRemove …), the edit card
// lists them in the tab Handles (DiagramEditCardModel.js), the canvas draws the mode of a node's
// handles (DiagramRender.jsx).
//
// A handle is never a reference point (what a parametric constraint measures from) and never a
// resize handle (the frame of the selection): card-diagram-impl.md#the-words-of-a-node.

export const HANDLE_SIDE_LIST = ['left', 'right', 'top', 'bottom'];
export const HANDLE_SIDE_LABEL = { left: 'Left', right: 'Right', top: 'Top', bottom: 'Bottom' };
export const HANDLE_DIRECTION_LIST = ['in', 'out', 'both'];
export const HANDLE_DIRECTION_LABEL = { in: 'In', out: 'Out', both: 'Both' };
// the order a side is offered in for a handle added without one: where lines usually leave first
const SIDE_ADD_ORDER = ['right', 'left', 'bottom', 'top'];
// how far along a side a handle dragged snaps to: twentieths, hundredths with Shift
export const HANDLE_OFFSET_STEP = 0.05;
export const HANDLE_OFFSET_STEP_FINE = 0.01;

const round2 = value => Math.round(value * 100) / 100;
const clamp01 = value => Math.min(1, Math.max(0, value));

// the handles of a node as written, read with their defaults: the part `body`, the place 0.5 along
// its side, many lines
export function handleListOf(node) {
	return (node?.handles ?? []).map(handle => ({
		...handle,
		attachPolicy: handle.attachPolicy ?? 'multiple',
		anchor: { target: handle.anchor?.target ?? 'body', side: handle.anchor?.side, offset: handle.anchor?.offset ?? 0.5 },
	}));
}

// the anchor written for a place: the defaults left out, as an author writes it
export function handleAnchorWrite({ target, side, offset }) {
	return { ...(target && target !== 'body' ? { target } : {}), side, ...(offset !== undefined && offset !== 0.5 ? { offset: round2(offset) } : {}) };
}

// a free place on a side of a part: the middle of the widest gap between the handles standing there
// and the two ends of the side (0.5 on an empty side, 0.25 beside one at the middle)
export function handleOffsetFreeOf(handleList, target, side) {
	const offsetList = handleList.filter(handle => handle.anchor.target === target && handle.anchor.side === side).map(handle => handle.anchor.offset).sort((a, b) => a - b);
	if (!offsetList.length) return 0.5;
	const stopList = [0, ...offsetList, 1];
	let best = { width: -1, at: 0.5 };
	for (let index = 0; index + 1 < stopList.length; index++) {
		const width = stopList[index + 1] - stopList[index];
		if (width > best.width + 1e-9) best = { width, at: (stopList[index] + stopList[index + 1]) / 2 };
	}
	return round2(best.at);
}

// the side a handle added to a part without a side goes on: of those the part offers, the one with
// the fewest handles, in the order right, left, bottom, top
export function handleSideFreeOf(handleList, target, sideList) {
	const countOf = side => handleList.filter(handle => handle.anchor.target === target && handle.anchor.side === side).length;
	const orderList = SIDE_ADD_ORDER.filter(side => sideList.includes(side));
	return orderList.reduce((best, side) => (best === null || countOf(side) < countOf(best) ? side : best), null) ?? sideList[0];
}

// a new id for a handle on a part and a side: the part and the side (body-right, email-left,
// footer-bottom), with a number when taken. Self-assigned: an author never types it
export function handleIdNew(handleList, target, side) {
	const base = ['header', 'body', CARD_FOOTER_ANCHOR].includes(target) ? target : target.split('/').slice(1).join('/') || target;
	let id = `${base}-${side}`;
	for (let suffix = 1; handleList.some(handle => handle.id === id); suffix++) id = `${base}-${side}-${suffix}`;
	return id;
}

// where a point puts a handle on a part: the side of the part nearest to the point (of those it
// offers), and how far along that side, to a step. rect: the box of the part, in the coordinates of
// the point ({ left, top, width, height })
export function handlePlaceOfPoint(rect, point, sideList, step = HANDLE_OFFSET_STEP) {
	const right = rect.left + rect.width;
	const bottom = rect.top + rect.height;
	const outside = (value, low, high) => Math.max(0, low - value, value - high);
	const distanceOf = {
		left: Math.hypot(point.x - rect.left, outside(point.y, rect.top, bottom)),
		right: Math.hypot(point.x - right, outside(point.y, rect.top, bottom)),
		top: Math.hypot(point.y - rect.top, outside(point.x, rect.left, right)),
		bottom: Math.hypot(point.y - bottom, outside(point.x, rect.left, right)),
	};
	// beyond a corner both sides measure to the corner: the one the point is farther out from wins (a
	// handle dragged down past the bottom left corner goes to the bottom)
	const outOf = { left: rect.left - point.x, right: point.x - right, top: rect.top - point.y, bottom: point.y - bottom };
	const isBetter = (item, best) => distanceOf[item] < distanceOf[best] - 1e-6 || (Math.abs(distanceOf[item] - distanceOf[best]) <= 1e-6 && outOf[item] > outOf[best]);
	const side = sideList.reduce((best, item) => (best === null || isBetter(item, best) ? item : best), null) ?? 'right';
	const along = side === 'top' || side === 'bottom' ? (point.x - rect.left) / (rect.width || 1) : (point.y - rect.top) / (rect.height || 1);
	return { side, offset: round2(clamp01(Math.round(clamp01(along) / step) * step)) };
}

// where the lines on a handle go when it is taken away: each to another handle of the same part that
// takes it (the one on another side first, as a row's left and right), else a free end where the
// handle was. -> [{ connection, role, handleIdTo | null }]
export function handleRemovePlanOf(handleList, handleId, attachedList, acceptReasonOf) {
	const handle = handleList.find(item => item.id === handleId);
	if (!handle) return [];
	const otherList = handleList.filter(item => item.id !== handleId && item.anchor.target === handle.anchor.target)
		.sort((a, b) => Number(a.anchor.side === handle.anchor.side) - Number(b.anchor.side === handle.anchor.side));
	// a handle taking one line takes one of them at most
	const takenIdSet = new Set();
	return attachedList.map(({ connection, role }) => {
		const to = otherList.find(other => !(other.attachPolicy === 'single' && takenIdSet.has(other.id)) && !acceptReasonOf(connection, role, other));
		if (to) takenIdSet.add(to.id);
		return { connection, role, handleIdTo: to?.id ?? null };
	});
}
