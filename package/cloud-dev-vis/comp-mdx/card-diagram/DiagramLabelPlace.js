import { labelAlongFits, labelAngleOf, labelSizeEstimate, routePathPolylineGet, routePolylineLengthGet, routePolylinePointAt, routePolylineStretchAt } from './DiagramRoute.js';

export { labelSizeEstimate };

// Where the label of a line goes along it, from rectangles and paths alone, so a label can be
// read (card-diagram-arrange.md#labels). It knows no kind of card. Any arranger may use it.
//
// Each label tries places along its line, and a place costs what it would cover: a card most,
// then another label, then other lines and the bends of its own line; a little for standing
// close to a card, or leaving the place the author asked for. The labels are placed one after another, the shortest line first,
// having the fewest places, then each is placed again knowing where the others went, until
// nothing moves. It is a heuristic: it finds a good place, not the best one.
//
//   rectList   [{ id, x, y, width, height }]   what a label should not cover
//   lineList   [{ id, d, text?, position?, distance? }]   a line with text has a label to place;
//                                              every line counts as something a label covers.
//                                              distance: its label stands that far along it from
//                                              its start, not moved, and the others keep clear of it;
//                                              positionFixed: the same at a part of its length (a label
//                                              whose position the author set: label.isPositionSet);
//                                              distanceWanted: where it starts from instead of position;
//                                              orientation 'along': its words turned along the line
//                                              where they stand when they fit on its straight stretch
//                                              there (labelAlongFits), level where they would not;
//                                              'alongForce': turned wherever it stands, and a place too
//                                              near a corner for its words costs almost as a card
//   answers    { positionById, reportList }    a report for a label left over a card
const COST_CARD = 1000;
const COST_CARD_NEAR = 20;
const COST_LABEL = 300;
const COST_LINE = 6;
const COST_BEND = 3;
const COST_LEAVE = 2;
// a label along its line running past a corner of it: its words would leave the line
const COST_ALONG_CORNER = 400;
const LABEL_MARGIN = 3;
const STEP_PIXEL = 16;
const PLACE_COUNT_MIN = 9;
const PLACE_COUNT_MAX = 64;
const SWEEP_MAX = 4;

// a band of labels (the lane router's labelBand): as wide as the widest of its labels, room on each side
export const LABEL_BAND_PAD = 16;
export function labelBandWidthOf(textList) {
	const list = (textList ?? []).filter(Boolean);
	return list.length ? Math.ceil(Math.max(...list.map((text) => labelSizeEstimate(text).width)) + LABEL_BAND_PAD) : 0;
}


const rectOfLabel = (point, size, margin = 0) => ({ x: point.x - size.width / 2 - margin, y: point.y - size.height / 2 - margin, width: size.width + 2 * margin, height: size.height + 2 * margin });

// the box a label covers turned by an angle (degrees): its words along a vertical line stand as tall as they are long
export function labelSizeTurned(size, angle) {
	if (!angle) return size;
	const radian = (angle * Math.PI) / 180;
	const [cos, sin] = [Math.abs(Math.cos(radian)), Math.abs(Math.sin(radian))];
	return { width: size.width * cos + size.height * sin, height: size.width * sin + size.height * cos };
}

function overlapPartOf(a, b) {
	const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
	const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
	return width > 0 && height > 0 ? (width * height) / (a.width * a.height) : 0;
}

// a segment against a rectangle (Liang-Barsky)
function segmentMeetsRect(from, to, rect) {
	let enter = 0;
	let leave = 1;
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	for (const [delta, near, far] of [[dx, rect.x - from.x, rect.x + rect.width - from.x], [dy, rect.y - from.y, rect.y + rect.height - from.y]]) {
		if (delta === 0) {
			if (near > 0 || far < 0) return false;
			continue;
		}
		const a = near / delta;
		const b = far / delta;
		enter = Math.max(enter, Math.min(a, b));
		leave = Math.min(leave, Math.max(a, b));
		if (enter > leave) return false;
	}
	return true;
}

const polylineMeetsRect = (polyline, rect) => polyline.slice(1).some((point, index) => segmentMeetsRect(polyline[index], point, rect));

// a corner of a line under its label: the label does not read as lying on the line
function bendIsUnder(polyline, rect) {
	for (let index = 1; index < polyline.length - 1; index += 1) {
		const [before, point, after] = [polyline[index - 1], polyline[index], polyline[index + 1]];
		const isInside = point.x > rect.x && point.x < rect.x + rect.width && point.y > rect.y && point.y < rect.y + rect.height;
		if (!isInside) continue;
		const cross = (point.x - before.x) * (after.y - point.y) - (point.y - before.y) * (after.x - point.x);
		if (Math.abs(cross) > 1) return true;
	}
	return false;
}

export function labelPositionListPlace({ rectList = [], lineList = [] }) {
	const allList = lineList.map((line) => {
		const polyline = routePathPolylineGet(line.d);
		return { ...line, polyline, length: routePolylineLengthGet(polyline) };
	});
	const labelList = allList.filter((line) => line.text && line.polyline.length > 1 && line.length > 0).map((line) => {
		const size = labelSizeEstimate(line.text);
		const count = Math.max(PLACE_COUNT_MIN, Math.min(PLACE_COUNT_MAX, Math.round(line.length / STEP_PIXEL)));
		const isFixed = line.distance !== undefined || line.positionFixed !== undefined;
		const wanted = line.distance !== undefined ? Math.min(1, line.distance / line.length)
			: line.positionFixed !== undefined ? Math.min(1, Math.max(0, line.positionFixed))
				: line.distanceWanted !== undefined ? Math.min(1, line.distanceWanted / line.length) : line.position ?? 0.5;
		const partList = isFixed ? [] : Array.from({ length: count }, (_, index) => (index + 0.5) / count);
		const isAlong = line.orientation === 'along' || line.orientation === 'alongForce';
		const isForced = line.orientation === 'alongForce';
		return { line, size, wanted, isFixed, placeList: [wanted, ...partList].map((part) => {
			const point = routePolylinePointAt(line.polyline, part);
			if (!isAlong) return { part, rect: rectOfLabel(point, size, LABEL_MARGIN), rectBare: rectOfLabel(point, size) };
			// along: turned where its words fit on the stretch, level where they would run past its end
			const stretch = routePolylineStretchAt(line.polyline, part);
			const fits = labelAlongFits(stretch, size.width);
			if (!fits && !isForced) return { part, rect: rectOfLabel(point, size, LABEL_MARGIN), rectBare: rectOfLabel(point, size) };
			const sizeTurned = labelSizeTurned(size, labelAngleOf(stretch.dx, stretch.dy));
			return { part, rect: rectOfLabel(point, sizeTurned, LABEL_MARGIN), rectBare: rectOfLabel(point, sizeTurned), isOnCorner: !fits };
		}) };
	}).sort((a, b) => a.line.length - b.line.length);
	const placedById = new Map();
	const costOf = (label, place) => {
		let cost = COST_LEAVE * Math.abs(place.part - label.wanted) + (place.isOnCorner ? COST_ALONG_CORNER : 0);
		for (const rect of rectList) {
			const part = overlapPartOf(place.rectBare, rect);
			if (part > 0) cost += COST_CARD * (1 + part);
			else if (overlapPartOf(place.rect, rect) > 0) cost += COST_CARD_NEAR;
		}
		for (const [id, placed] of placedById) {
			if (id === label.line.id) continue;
			const part = overlapPartOf(place.rect, placed.rect);
			if (part > 0) cost += COST_LABEL * (1 + part);
		}
		for (const other of allList) {
			if (other.id !== label.line.id && polylineMeetsRect(other.polyline, place.rect)) cost += COST_LINE;
		}
		if (bendIsUnder(label.line.polyline, place.rect)) cost += COST_BEND;
		return cost;
	};
	const placeBest = (label) => {
		let best = null;
		let costBest = Infinity;
		for (const place of label.placeList) {
			const cost = costOf(label, place);
			if (cost < costBest - 1e-6) {
				best = place;
				costBest = cost;
			}
		}
		return { place: best, cost: costBest };
	};
	const costById = new Map();
	for (let sweep = 0; sweep < SWEEP_MAX; sweep += 1) {
		let isMoved = false;
		for (const label of labelList) {
			const { place, cost } = placeBest(label);
			if (placedById.get(label.line.id) !== place) isMoved = true;
			placedById.set(label.line.id, place);
			costById.set(label.line.id, cost);
		}
		if (!isMoved) break;
	}
	const round = (value) => Math.round(value * 1000) / 1000;
	return {
		positionById: Object.fromEntries(labelList.filter((label) => !label.isFixed).map((label) => [label.line.id, round(placedById.get(label.line.id).part)])),
		reportList: labelList.filter((label) => costById.get(label.line.id) >= COST_CARD).map((label) => ({ kind: 'label', connectionId: label.line.id, message: `${label.line.id}: no place found for its label clear of the cards` })),
	};
}
