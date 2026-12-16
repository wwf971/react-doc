import { routePathRead, routeOverlapPairGet, routeResolve, routeTypeIsRightAngle } from './DiagramRoute.js';
import { lineTypeOfConnection } from './DiagramArrange.js';
import { labelPositionListPlace } from './DiagramLabelPlace.js';
import { endpointKeyOf } from './DiagramERData.js';

// The routes of the right-angled lines of a diagram of cards standing in columns, from where
// the cards and the ends of the lines are (card-diagram-arrange.md#the-lane-router). It knows
// rectangles and points, nothing of tables: the arrangers of ER diagrams route with it, and the
// arrangers of layers read downward route with it turned a quarter (DiagramArrangeLayers.js).
//
//   column   the cards whose widths overlap; the columns are read off the rectangles, so
//            cards placed by hand work as well as generated ones
//   gap      the free space beside a column; gap i stands left of column i
//   lane     a vertical track in a gap, kept for one line
//   track    a horizontal stretch across columns, between their cards
//   level    a horizontal stretch just above or below a card with a handle on top or bottom
//   strip    the lanes of a gap nearest one of its columns, for the lines leaving that column only to
//            come down (or up) to a card standing in or under the gap (level lines): they turn first,
//            before the band of labels and the other lanes, whose stretches they would cover otherwise
//
// A card whose lines all meet it at its top or bottom (a node standing under a gap, lines coming down to
// it) stands in no column: the lines between the columns pass it by, as they pass the room under a card;
// it is still a card the tracks and the levels keep off. A card with no line at all stands in a column.
// Lines are placed one after the other, each checked against those placed: the preferred
// place first, then others, so what a simple order cannot foresee (two rows at one height
// in different columns) is found and avoided rather than assumed away.
export const LANE_SPACING_MIN = 12;
const LANE_SPACING_OUTER = 18;
const TRACK_STEP = 10;
const CARD_MARGIN = 8;
export const LEVEL_FIRST = 14;
export const LEVEL_STEP = 9;
const CANDIDATE_MAX = 150;
// with lineSpacing (a roomy routing): the places weighed for a line, and what a crossing and a
// stretch running near another line cost, in pixels of length
const CANDIDATE_MAX_ROOMY = 700;
const CROSSING_COST = 140;
const NEAR_COST = 4;
// a track nearer the lines or cards beside it than a few spacings costs that much a pixel: the track
// stands in the middle of what is beside it, at equal distance from both, even a little out of the
// straight way (more than the length a jog adds, less than a crossing)
const CRAMP_COST = 3;
const CRAMP_SPACING_COUNT = 5;
// how many times the tracks are moved again, each knowing where the others went
const TRACK_SWEEP_MAX = 6;
// the lanes of a strip apart: level lines are often drawn thick (a key, a path through the cards)
export const STRIP_STEP = 16;
const isVertical = (end) => end.side === 'top' || end.side === 'bottom';
const FLOAT = -1;

export function diagramColumnListGet(rectList) {
	const sorted = rectList.filter((rect) => !rect.isBackground).sort((a, b) => a.x - b.x);
	const columnList = [];
	for (const rect of sorted) {
		const last = columnList[columnList.length - 1];
		if (last && rect.x < last.right) {
			last.right = Math.max(last.right, rect.x + rect.width);
			last.idList.push(rect.id);
		} else columnList.push({ left: rect.x, right: rect.x + rect.width, idList: [rect.id] });
	}
	return columnList;
}

// how a line goes, and which gaps it needs a lane in. null: it is left as it is
function planOf(line, columnOf) {
	const gapOf = (end, nodeId) => columnOf.get(nodeId) + (end.side === 'right' ? 1 : 0);
	const sourceVertical = isVertical(line.source);
	const targetVertical = isVertical(line.target);
	if (sourceVertical && targetVertical) return null;
	if (targetVertical) return { line, kind: 'level-target', gapSource: gapOf(line.source, line.sourceNodeId) };
	if (sourceVertical) return { line, kind: 'level-source', gapTarget: gapOf(line.target, line.targetNodeId) };
	const gapSource = gapOf(line.source, line.sourceNodeId);
	const gapTarget = gapOf(line.target, line.targetNodeId);
	return gapSource === gapTarget ? { line, kind: 'single', gapSource, gapTarget } : { line, kind: 'double', gapSource, gapTarget };
}

// the lanes each gap needs, in the order they stand from left to right: what arrives at the
// column at its left, what leaves that column, what arrives at the column at its right, what
// leaves that column. of lines going to one card, the farther a row from where it arrives,
// the nearer the card it turns; of lines leaving, the lower a row, the nearer its column. so
// lines of one kind do not cross each other
function laneDemandListGet(planList, columnOf) {
	const demandByGap = new Map();
	const targetRank = new Map();
	const add = (gap, plan, role) => {
		const nodeId = role === 'target' ? plan.line.targetNodeId : plan.line.sourceNodeId;
		const isLeft = columnOf.get(nodeId) < gap;
		const rank = role === 'target' ? (isLeft ? 0 : 2) : (isLeft ? 1 : 3);
		const { source, target, targetKey } = plan.line;
		if (!targetRank.has(targetKey)) targetRank.set(targetKey, targetRank.size);
		const list = demandByGap.get(gap) ?? [];
		list.push({ plan, role, rank, targetRank: targetRank.get(targetKey), distance: Math.abs(source.y - target.y), rowY: source.y });
		demandByGap.set(gap, list);
	};
	for (const plan of planList) {
		if (plan.kind === 'single') add(plan.gapSource, plan, 'target');
		if (plan.kind === 'double' || plan.kind === 'level-target') add(plan.gapSource, plan, 'source');
		if (plan.kind === 'double' || plan.kind === 'level-source') add(plan.gapTarget, plan, 'target');
	}
	for (const list of demandByGap.values()) {
		list.sort((a, b) => a.rank - b.rank
			|| (a.rank === 0 ? a.targetRank - b.targetRank || b.distance - a.distance : 0)
			|| (a.rank === 2 ? a.targetRank - b.targetRank || a.distance - b.distance : 0)
			|| (a.rank === 1 ? b.rowY - a.rowY : 0)
			|| (a.rank === 3 ? a.rowY - b.rowY : 0));
	}
	return demandByGap;
}

// how many lanes each gap needs: what an arranger placing the columns makes room for
export function diagramLaneCountByGapGet(lineList, columnOf) {
	const planList = lineList.map((line) => planOf(line, columnOf)).filter(Boolean);
	return new Map([...laneDemandListGet(planList, columnOf)].map(([gap, list]) => [gap, list.length]));
}

function endsOf(line) {
	const { source, target } = line;
	return { sourceX: source.x, sourceY: source.y, sourcePosition: source.side, targetX: target.x, targetY: target.y, targetPosition: target.side };
}

// a route through points: both anchors follow the target, so a track stays straight
function routeThrough(line, pointList) {
	const round = (value) => Math.round(value * 10) / 10;
	return { anchorList: pointList.map((point, index) => ({ id: `a${index + 1}`, along: 1, x: round(point.x - line.target.x), y: round(point.y - line.target.y) })) };
}

// measureType: the line type candidates are measured with against the lines placed: their own by
// default; 'step' measures with sharp corners, since a rounded corner shortens the runs it joins and
// hides a stretch two lines share by the length of its radius, a junction a reader still sees.
// laneMargin: no lane of a gap stands nearer its sides than that, so a line turns that far from a
// card or a block at least, and from where any line leaves into the gap (an end past its card: after
// the words of an icon node filling it). The lanes stand evenly between the two margins, a place
// kept at each margin for a line that must turn before or after all the others (two rows at one
// height: the outer places below). Without it the lanes share the gap evenly with its two edges,
// the outer places halfway to the cards. A gap too narrow for the margins and its places
// LANE_SPACING_MIN apart shares it evenly
export function diagramLaneWidthOf(laneCount, laneMargin, laneSpacing = LANE_SPACING_MIN) {
	return laneCount > 0 ? 2 * (laneMargin ?? 0) + Math.max(LANE_SPACING_MIN, laneSpacing ?? 0) * (laneCount + 1) : 0;
}

// labelBand: beside a column, on the side its lines leave into a gap, a band where the labels of
// those lines stand one under another, at its middle: no lane enters it, and each such line is
// answered how far along it from where it leaves its label stands (labelDistanceById), so the labels
// of a column of rows read as one more column. A number: every band that wide; true: each as wide
// as the widest label of the lines leaving there (labelWidthById: the width of a line's label, a
// line without one not in a band). A caller sizes the gap for its bands and its lanes
// labelFixedIdList: lines whose label the author set (label.isPositionSet): no band holds them
// lineSpacing: a roomy routing. A line keeps that far from the cards it passes (its tracks, and its
// lanes from the cards of a gap: the lane margin, unless one is given) and from the lines placed
// before it, running beside them; of the ways free of other lines, the one with the fewest
// crossings and the shortest way is taken, weighed over many places, rather than the first found.
// A caller sizes its gaps for it (diagramLaneWidthOf with the same spacing)
export function diagramLinesRoute({ rectList, lineList, placedList = [], measureType, laneMargin, labelBand = 0, labelWidthById = {}, labelFixedIdList = [], lineSpacing = 0 }) {
	const spacing = Number(lineSpacing) > 0 ? Number(lineSpacing) : 0;
	const isRoomy = spacing > 0;
	if (isRoomy && !(laneMargin > 0)) laneMargin = spacing;
	// how far a track keeps from the cards it passes
	const trackClearance = isRoomy ? Math.max(CARD_MARGIN, spacing) : CARD_MARGIN;
	// a card met by its lines only at its top or bottom stands in no column (FLOAT: it has no gaps)
	const sideIdSet = new Set();
	const endIdSet = new Set();
	for (const line of lineList) {
		for (const [end, nodeId] of [[line.source, line.sourceNodeId], [line.target, line.targetNodeId]]) {
			endIdSet.add(nodeId);
			if (!isVertical(end)) sideIdSet.add(nodeId);
		}
	}
	const floatIdSet = new Set([...endIdSet].filter((id) => !sideIdSet.has(id)));
	const columnList = diagramColumnListGet(rectList.filter((rect) => !floatIdSet.has(rect.id)));
	const columnOf = new Map();
	columnList.forEach((column, index) => column.idList.forEach((id) => columnOf.set(id, index)));
	for (const id of floatIdSet) if (rectList.some((rect) => rect.id === id)) columnOf.set(id, FLOAT);
	const obstacleList = rectList.filter((rect) => !rect.isBackground);
	const reportList = [];
	const routeById = {};
	const planList = [];
	for (const line of lineList) {
		const plan = columnOf.has(line.sourceNodeId) && columnOf.has(line.targetNodeId) ? planOf(line, columnOf) : null;
		if (plan) planList.push(plan);
		else {
			reportList.push({ kind: 'skipped', connectionId: line.id, message: `${line.id}: both of its ends leave a card through its top or bottom, which these rules do not route` });
			placedList = [...placedList, lineFinished(line, routeResolve(measureType ?? line.type, null, endsOf(line)).d)];
		}
	}
	// the lanes of each gap, evenly spaced. with a margin, a side of a gap is the farther of its column
	// and of the ends of lines leaving that column into it
	const demandByGap = laneDemandListGet(planList, columnOf);
	const edgeByGap = new Map();
	if (laneMargin > 0) {
		for (const { line } of planList) {
			for (const [end, nodeId] of [[line.source, line.sourceNodeId], [line.target, line.targetNodeId]]) {
				if (isVertical(end)) continue;
				const gap = columnOf.get(nodeId) + (end.side === 'right' ? 1 : 0);
				const edge = edgeByGap.get(gap) ?? { from: -Infinity, to: Infinity };
				if (end.side === 'right') edge.from = Math.max(edge.from, end.x);
				else edge.to = Math.min(edge.to, end.x);
				edgeByGap.set(gap, edge);
			}
		}
	}
	// the strips of a gap between two columns: its level lines, each at the side of the column it leaves
	// or reaches, nearest that column (with a margin: from the margin on), STRIP_STEP apart; the others
	// between the strips. A gap too narrow for its strips and the others keeps none
	const stripByGap = new Map();
	const sideOfGap = (gap) => {
		const edge = edgeByGap.get(gap);
		return { from: Math.max(columnList[gap - 1].right, edge?.from ?? -Infinity), to: Math.min(columnList[gap].left, edge?.to ?? Infinity) };
	};
	for (const [gap, list] of demandByGap) {
		if (gap === 0 || gap === columnList.length) continue;
		const isLevel = (demand) => demand.plan.kind === 'level-target' || demand.plan.kind === 'level-source';
		const isLeftOf = (demand) => columnOf.get(demand.role === 'target' ? demand.plan.line.targetNodeId : demand.plan.line.sourceNodeId) < gap;
		const leftList = list.filter((demand) => isLevel(demand) && isLeftOf(demand));
		const rightList = list.filter((demand) => isLevel(demand) && !isLeftOf(demand));
		if (!leftList.length && !rightList.length) continue;
		const middleList = list.filter((demand) => !isLevel(demand));
		const { from, to } = sideOfGap(gap);
		// a strip stands clear of its column: half a step past the margin
		const margin = Math.max(laneMargin ?? 0, LANE_SPACING_OUTER) + STRIP_STEP / 2;
		const need = 2 * margin + STRIP_STEP * (Math.max(0, leftList.length - 1) + Math.max(0, rightList.length - 1)) + (leftList.length && rightList.length ? STRIP_STEP : 0) + LANE_SPACING_MIN * (middleList.length + 1);
		if (to - from < need) continue;
		const leftX = leftList.map((_, index) => from + margin + STRIP_STEP * index);
		const rightX = rightList.map((_, index) => to - margin - STRIP_STEP * (rightList.length - 1 - index));
		stripByGap.set(gap, { leftList, rightList, leftX, rightX, from: leftX.length ? leftX[leftX.length - 1] + STRIP_STEP / 2 : from, to: rightX.length ? rightX[0] - STRIP_STEP / 2 : to });
		demandByGap.set(gap, [...leftList, ...middleList, ...rightList]);
	}
	// the bands of the labels: a side of a gap the lines of a column leave into, from the farther of
	// the column, of their ends and of its strip
	const bandByGap = new Map();
	const labelDistanceById = {};
	const bandWidthOf = (lineId) => (labelBand === true ? labelWidthById[lineId] ?? 0 : Number(labelBand) || 0);
	const labelFixedIdSet = new Set(labelFixedIdList);
	const bandLineList = planList.filter(({ line }) => !isVertical(line.source) && !labelFixedIdSet.has(line.id) && bandWidthOf(line.id) > 0);
	for (const { line } of bandLineList) {
		const end = line.source;
		const isFrom = end.side === 'right';
		const gap = columnOf.get(line.sourceNodeId) + (isFrom ? 1 : 0);
		if (gap === 0 || gap === columnList.length) continue;
		const strip = stripByGap.get(gap);
		const band = bandByGap.get(gap) ?? { from: Math.max(columnList[gap - 1].right, strip?.leftX.length ? strip.from : -Infinity), to: Math.min(columnList[gap].left, strip?.rightX.length ? strip.to : Infinity), widthFrom: 0, widthTo: 0 };
		if (isFrom) { band.from = Math.max(band.from, end.x); band.widthFrom = Math.max(band.widthFrom, bandWidthOf(line.id)); } else { band.to = Math.min(band.to, end.x); band.widthTo = Math.max(band.widthTo, bandWidthOf(line.id)); }
		bandByGap.set(gap, band);
	}
	// a gap too narrow for its bands and its lanes 12 px apart keeps no band: its labels are placed as ever
	for (const [gap, band] of [...bandByGap]) {
		const room = band.to - band.from - band.widthFrom - band.widthTo;
		const strip = stripByGap.get(gap);
		const middleCount = (demandByGap.get(gap)?.length ?? 0) - (strip ? strip.leftList.length + strip.rightList.length : 0);
		if (room >= LANE_SPACING_MIN * (middleCount + 1)) continue;
		bandByGap.delete(gap);
		reportList.push({ kind: 'narrow', message: `a gap of ${Math.round(band.to - band.from)} px has no room for its bands of labels (${Math.round(band.widthFrom + band.widthTo)} px) and its lanes` });
	}
	for (const { line } of bandLineList) {
		const end = line.source;
		const isFrom = end.side === 'right';
		const band = bandByGap.get(columnOf.get(line.sourceNodeId) + (isFrom ? 1 : 0));
		if (!band) continue;
		const middle = isFrom ? band.from + band.widthFrom / 2 : band.to - band.widthTo / 2;
		labelDistanceById[line.id] = Math.round(Math.abs(middle - end.x) * 10) / 10;
	}
	const slotListByGap = new Map();
	const outerByGap = new Map();
	const preferredOf = new Map();
	for (const [gap, list] of demandByGap) {
		const count = list.length;
		const isOuterLeft = gap === 0;
		const isOuterRight = gap === columnList.length;
		let slotList;
		if (isOuterLeft) slotList = list.map((_, index) => columnList[0].left - LANE_SPACING_OUTER * (count - index));
		else if (isOuterRight) slotList = list.map((_, index) => columnList[columnList.length - 1].right + LANE_SPACING_OUTER * (index + 1));
		else {
			const edge = edgeByGap.get(gap);
			const band = bandByGap.get(gap);
			const strip = stripByGap.get(gap);
			// the lanes other than the strips' between them: a strip stands for the margin of its side
			const middleCount = count - (strip ? strip.leftList.length + strip.rightList.length : 0);
			const marginFrom = strip?.leftX.length ? 0 : laneMargin;
			const marginTo = strip?.rightX.length ? 0 : laneMargin;
			const from = Math.max(columnList[gap - 1].right, edge?.from ?? -Infinity, band?.widthFrom ? band.from + band.widthFrom : -Infinity, strip?.leftX.length ? strip.from : -Infinity);
			const width = Math.min(columnList[gap].left, edge?.to ?? Infinity, band?.widthTo ? band.to - band.widthTo : Infinity, strip?.rightX.length ? strip.to : Infinity) - from;
			const spacing = width / (middleCount + 1);
			// with a margin: count + 2 places evenly from one margin to the other, the first and the last outer
			const step = laneMargin > 0 ? (width - marginFrom - marginTo) / (middleCount + 1) : 0;
			const middleList = step >= LANE_SPACING_MIN ? Array.from({ length: middleCount }, (_, index) => from + marginFrom + step * (index + 1)) : Array.from({ length: middleCount }, (_, index) => from + spacing * (index + 1));
			if (step >= LANE_SPACING_MIN) outerByGap.set(gap, [from + marginFrom, from + width - marginTo]);
			slotList = strip ? [...strip.leftX, ...middleList, ...strip.rightX] : middleList;
			// the places beyond the outermost lanes stay out of a band too
			const innerList = middleList.length ? middleList : [from + width / 2];
			if (band && !outerByGap.has(gap)) outerByGap.set(gap, [(from + innerList[0]) / 2, (innerList[innerList.length - 1] + from + width) / 2]);
			if (middleCount && spacing < LANE_SPACING_MIN) reportList.push({ kind: 'narrow', message: `${count} lines cross a gap of ${Math.round(columnList[gap].left - from)} px: their lanes are ${Math.round(spacing)} px apart` });
		}
		slotListByGap.set(gap, { slotList, usedSet: new Set() });
		list.forEach((demand, index) => preferredOf.set(`${demand.plan.line.id}/${demand.role}`, { gap, index }));
	}
	// the places to try for a lane: its own, then the free ones nearest it, then between them
	const laneCandidateListOf = (lineId, role) => {
		const { gap, index } = preferredOf.get(`${lineId}/${role}`);
		const { slotList, usedSet } = slotListByGap.get(gap);
		const free = slotList.map((x, i) => ({ x, distance: Math.abs(i - index) })).filter((item) => !usedSet.has(item.x)).sort((a, b) => a.distance - b.distance).map((item) => item.x);
		const between = slotList.slice(1).map((x, i) => (x + slotList[i]) / 2).filter((x) => !usedSet.has(x));
		// beyond the outermost lanes: what a row at one height with this line's end needs, its lane
		// on the far side of the other's. in a gap between two columns, halfway to the card
		const outer = gap === columnList.length ? [slotList[slotList.length - 1] + LANE_SPACING_OUTER / 2]
			: gap === 0 ? [slotList[0] - LANE_SPACING_OUTER / 2]
			: outerByGap.get(gap) ?? [(columnList[gap - 1].right + slotList[0]) / 2, (slotList[slotList.length - 1] + columnList[gap].left) / 2];
		return [...free.slice(0, 4), ...outer.filter((x) => !usedSet.has(x)), ...free.slice(4), ...between].map((x) => ({ gap, x }));
	};
	// the box of the runs of a way: lines whose boxes stand apart neither share a stretch nor cross
	const boxOf = (runList) => {
		const box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
		for (const run of runList) {
			box.left = Math.min(box.left, run.from.x, run.to.x);
			box.right = Math.max(box.right, run.from.x, run.to.x);
			box.top = Math.min(box.top, run.from.y, run.to.y);
			box.bottom = Math.max(box.bottom, run.from.y, run.to.y);
		}
		return box;
	};
	const boxesApart = (a, b, margin) => a.left > b.right + margin || a.right < b.left - margin || a.top > b.bottom + margin || a.bottom < b.top - margin;
	const placedReadList = placedList.map((line) => ({ ...line, read: routePathRead(line.d) }));
	const conflictOf = (candidate) => {
		let length = 0;
		const box = boxOf(candidate.read.runList);
		for (const placed of placedReadList) {
			placed.box ??= boxOf(placed.read.runList);
			if (candidate.read.runList.length && placed.read.runList.length && boxesApart(box, placed.box, 4)) continue;
			const overlap = routeOverlapPairGet(candidate, placed);
			if (overlap) length += overlap.length || 1;
		}
		return length;
	};
	const horizontalIsFree = (y, xA, xB, idList) => obstacleList.every((rect) => idList.includes(rect.id)
		|| Math.max(xA, xB) <= rect.x - CARD_MARGIN || Math.min(xA, xB) >= rect.x + rect.width + CARD_MARGIN
		|| y <= rect.y - CARD_MARGIN || y >= rect.y + rect.height + CARD_MARGIN);
	// a roomy routing weighs a way by its length, its crossings and how long it runs near another line;
	// a line placed whose box, widened by the spacing, misses the way's box costs nothing
	const lengthOf = (runList) => runList.reduce((sum, run) => sum + Math.abs(run.to.x - run.from.x) + Math.abs(run.to.y - run.from.y), 0);
	// touchSet: the lines placed one of whose runs lies on one of the way's (those alone may share a stretch with it)
	const roomCostOf = (candidate, touchSet) => {
		const runList = candidate.read.runList;
		const box = boxOf(runList);
		let cost = 0;
		for (const placed of placedReadList) {
			placed.box ??= boxOf(placed.read.runList);
			if (boxesApart(box, placed.box, spacing)) continue;
			for (const a of runList) {
				for (const b of placed.read.runList) {
					const isVerticalA = Math.abs(a.from.x - a.to.x) < 0.5;
					const isVerticalB = Math.abs(b.from.x - b.to.x) < 0.5;
					if (isVerticalA === isVerticalB) {
						const [across, along] = isVerticalA ? ['x', 'y'] : ['y', 'x'];
						const distance = Math.abs(a.from[across] - b.from[across]);
						if (distance >= spacing) continue;
						const from = Math.max(Math.min(a.from[along], a.to[along]), Math.min(b.from[along], b.to[along]));
						const to = Math.min(Math.max(a.from[along], a.to[along]), Math.max(b.from[along], b.to[along]));
						if (distance <= 2) { if (to >= from) touchSet.add(placed); continue; }
						if (to > from) cost += NEAR_COST * (to - from) * (1 - distance / spacing);
					} else {
						const [across, down] = isVerticalA ? [b, a] : [a, b];
						const x = down.from.x;
						const y = across.from.y;
						if (x > Math.min(across.from.x, across.to.x) + 1 && x < Math.max(across.from.x, across.to.x) - 1 && y > Math.min(down.from.y, down.to.y) + 1 && y < Math.max(down.from.y, down.to.y) - 1) cost += CROSSING_COST;
					}
				}
			}
		}
		return cost;
	};
	// costBest: a roomy way at least as long as the best weighed so far is not weighed further
	const tryPlace = (line, pointList, costBest = Infinity) => {
		// the way through its points is at least as long as the straight steps between them
		if (isRoomy && costBest < Infinity) {
			const stepList = [line.source, ...pointList, line.target];
			let lengthLeast = 0;
			for (let index = 1; index < stepList.length; index += 1) lengthLeast += Math.abs(stepList[index].x - stepList[index - 1].x) + Math.abs(stepList[index].y - stepList[index - 1].y);
			if (lengthLeast >= costBest) return { route: null, candidate: null, conflict: Infinity, cost: Infinity };
		}
		const route = routeThrough(line, pointList);
		const d = routeResolve(measureType ?? line.type, route, endsOf(line)).d;
		const candidate = { ...lineFinished(line, d), read: routePathRead(d) };
		if (!isRoomy) {
			const conflict = conflictOf(candidate);
			return { route, candidate, conflict, cost: conflict };
		}
		// roomy: its length, then what it costs beside the others, each enough to leave it once it costs
		// as much as the best; only then whether it lies on another, of the lines it touches alone
		const length = lengthOf(candidate.read.runList);
		if (length >= costBest) return { route, candidate, conflict: Infinity, cost: Infinity };
		const touchSet = new Set();
		const room = roomCostOf(candidate, touchSet);
		if (length + room >= costBest) return { route, candidate, conflict: Infinity, cost: Infinity };
		let conflict = 0;
		for (const placed of touchSet) {
			const overlap = routeOverlapPairGet(candidate, placed);
			if (overlap) conflict += overlap.length || 1;
		}
		return { route, candidate, conflict, cost: conflict * 1e6 + length + room };
	};
	const committedById = new Map();
	// counted up whenever what is placed changes (what is cached of it is read again)
	let placedVersion = 0;
	const commit = (line, best, laneList) => {
		placedVersion += 1;
		routeById[line.id] = best.route;
		placedReadList.push(best.candidate);
		for (const lane of laneList) slotListByGap.get(lane.gap).usedSet.add(lane.x);
		committedById.set(line.id, { candidate: best.candidate, laneList });
		if (best.conflict > 0) reportList.push({ kind: 'overlap', connectionId: line.id, message: `${line.id}: no way found free of other lines` });
	};
	// a line placed taken away again, to be placed anew knowing where the others went
	const release = (line) => {
		const committed = committedById.get(line.id);
		if (!committed) return;
		placedVersion += 1;
		const index = placedReadList.indexOf(committed.candidate);
		if (index >= 0) placedReadList.splice(index, 1);
		for (const lane of committed.laneList) slotListByGap.get(lane.gap).usedSet.delete(lane.x);
		for (let at = reportList.length - 1; at >= 0; at -= 1) if (reportList[at].kind === 'overlap' && reportList[at].connectionId === line.id) reportList.splice(at, 1);
		committedById.delete(line.id);
	};
	// the first way free of other lines; a roomy routing weighs them all (up to its count), the first of
	// equal ones kept, so the order of the places is still the preference
	let costBestNow = Infinity;
	const pickBest = (generator) => {
		let best = null;
		let count = 0;
		costBestNow = Infinity;
		for (const attempt of generator) {
			count += 1;
			if (!best || attempt.result.cost < best.result.cost) best = attempt;
			costBestNow = best.result.cost;
			if ((!isRoomy && best.result.conflict === 0) || count >= (isRoomy ? CANDIDATE_MAX_ROOMY : CANDIDATE_MAX)) break;
		}
		return best;
	};
	// lines into one gap first: they have one lane to choose
	for (const plan of planList.filter((item) => item.kind === 'single')) {
		const { line } = plan;
		const best = pickBest((function* () {
			for (const lane of laneCandidateListOf(line.id, 'target')) yield { lane, result: tryPlace(line, [{ x: lane.x, y: line.target.y }], costBestNow) };
		})());
		commit(line, best.result, [best.lane]);
	}
	// levels above or below a card: the lane nearest the card has the level farthest from it,
	// so a line coming back from farther passes under the end of a nearer one, not through it
	const levelPlanList = planList.filter((item) => item.kind === 'level-target' || item.kind === 'level-source');
	const laneOfPlan = (plan) => {
		const role = plan.kind === 'level-target' ? 'source' : 'target';
		const { gap, index } = preferredOf.get(`${plan.line.id}/${role}`);
		return slotListByGap.get(gap).slotList[index];
	};
	const levelOrder = [...levelPlanList].sort((a, b) => laneOfPlan(a) - laneOfPlan(b));
	// levels are counted per card: lines going to another card have nothing to do with these
	const levelNodeOf = (plan) => (plan.kind === 'level-target' ? plan.line.targetNodeId : plan.line.sourceNodeId);
	const levelGroupByNode = new Map();
	for (const plan of levelOrder) levelGroupByNode.set(levelNodeOf(plan), [...(levelGroupByNode.get(levelNodeOf(plan)) ?? []), plan]);
	levelOrder.forEach((plan) => {
		const { line } = plan;
		const role = plan.kind === 'level-target' ? 'source' : 'target';
		const end = plan.kind === 'level-target' ? line.target : line.source;
		const sign = end.side === 'top' ? -1 : 1;
		const group = levelGroupByNode.get(levelNodeOf(plan));
		const levelPreferred = group.length - 1 - group.indexOf(plan);
		const levelList = Array.from({ length: levelOrder.length + 4 }, (_, index) => index).sort((a, b) => Math.abs(a - levelPreferred) - Math.abs(b - levelPreferred));
		const owner = plan.kind === 'level-target' ? [line.sourceNodeId, line.targetNodeId] : [line.sourceNodeId, line.targetNodeId];
		const best = pickBest((function* () {
			for (const lane of laneCandidateListOf(line.id, role)) {
				for (const level of levelList) {
					const y = end.y + sign * (LEVEL_FIRST + LEVEL_STEP * level);
					if (!horizontalIsFree(y, lane.x, end.x, owner)) continue;
					yield { lane, result: tryPlace(line, [{ x: lane.x, y }], costBestNow) };
				}
			}
		})());
		if (best) commit(line, best.result, [best.lane]);
		else {
			const lane = laneCandidateListOf(line.id, role)[0];
			commit(line, tryPlace(line, [{ x: lane.x, y: end.y + sign * LEVEL_FIRST }]), [lane]);
		}
	});
	// lines across columns: a lane beside each end, a track between them clear of the cards
	const yAll = obstacleList.flatMap((rect) => [rect.y, rect.y + rect.height]);
	const yExtent = yAll.length ? Math.max(...yAll) - Math.min(...yAll) : 0;
	// the tracks of the lines placed that run beside a track across xFrom..xTo: their runs of the same
	// direction overlapping it there (a lane of a gap, between two columns, is no track)
	const besideCache = { version: -1, byKey: new Map() };
	const trackBesideListOf = (xFrom, xTo) => {
		if (besideCache.version !== placedVersion) besideCache.byKey = new Map();
		besideCache.version = placedVersion;
		const key = `${xFrom}|${xTo}`;
		if (besideCache.byKey.has(key)) return besideCache.byKey.get(key);
		const list = [];
		for (const placed of placedReadList) {
			for (const run of placed.read.runList) {
				if (Math.abs(run.from.y - run.to.y) > 0.5) continue;
				const runFrom = Math.min(run.from.x, run.to.x);
				const runTo = Math.max(run.from.x, run.to.x);
				if (Math.min(runTo, xTo) - Math.max(runFrom, xFrom) > CARD_MARGIN) list.push(run.from.y);
			}
		}
		list.sort((a, b) => a - b);
		besideCache.byKey.set(key, list);
		return list;
	};
	const trackIsFree = (y, xA, xB) => obstacleList.every((rect) => Math.max(xA, xB) <= rect.x - CARD_MARGIN || Math.min(xA, xB) >= rect.x + rect.width + CARD_MARGIN
		|| y <= rect.y - trackClearance || y >= rect.y + rect.height + trackClearance);
	const trackListOf = (line, xA, xB) => {
		const stepMax = Math.ceil((yExtent + 200) / TRACK_STEP);
		const list = [];
		for (let step = 0; step <= stepMax; step += 1) {
			for (const y of step === 0 ? [line.source.y] : [line.source.y + step * TRACK_STEP, line.source.y - step * TRACK_STEP]) {
				if (trackIsFree(y, xA, xB)) list.push(y);
			}
		}
		return list;
	};
	// a roomy routing: places in every stretch of free tracks, not only the nearest ones, those on the
	// way from one end to the other first. In a stretch: where it meets that way, and places half a
	// spacing apart from there, so one clear of the tracks placed before is among them
	const trackRoomyListOf = (line, xA, xB) => {
		const yLow = Math.min(line.source.y, line.target.y);
		const yHigh = Math.max(line.source.y, line.target.y);
		const detourOf = (y) => Math.max(0, yLow - y) + Math.max(0, y - yHigh);
		// the stretches free of the cards the track would pass, as far out as the other tracks look
		const yTop = Math.min(...yAll, line.source.y) - 100;
		const yBottom = Math.max(...yAll, line.source.y) + 100;
		const blockedList = obstacleList.filter((rect) => !(Math.max(xA, xB) <= rect.x - CARD_MARGIN || Math.min(xA, xB) >= rect.x + rect.width + CARD_MARGIN))
			.map((rect) => [rect.y - trackClearance, rect.y + rect.height + trackClearance]).sort((a, b) => a[0] - b[0]);
		const freeList = [];
		let reached = yTop;
		for (const [from, to] of blockedList) {
			if (from > reached) freeList.push([reached, from]);
			reached = Math.max(reached, to);
		}
		if (yBottom > reached) freeList.push([reached, yBottom]);
		// the tracks of the lines placed beside this one's (across the same columns): in the middle of
		// two of them, or of one and a card, is a place too
		const xFrom = Math.min(xA, xB);
		const xTo = Math.max(xA, xB);
		const besideList = trackBesideListOf(xFrom, xTo);
		const list = [];
		for (const [low, high] of freeList) {
			const center = Math.min(high, Math.max(low, (Math.max(low, yLow) + Math.min(high, yHigh)) / 2));
			for (const y of [center, Math.min(high, Math.max(low, line.source.y)), Math.min(high, Math.max(low, line.target.y))]) list.push(y);
			const edgeList = [low - trackClearance, ...besideList.filter((y) => y > low - trackClearance && y < high + trackClearance), high + trackClearance];
			for (let index = 1; index < edgeList.length; index += 1) {
				const middle = (edgeList[index - 1] + edgeList[index]) / 2;
				if (middle >= low && middle <= high) list.push(middle);
			}
			for (let step = 1; step <= 6; step += 1) {
				for (const y of [center + (step * spacing) / 2, center - (step * spacing) / 2]) if (y >= low && y <= high) list.push(y);
			}
		}
		return [...new Set(list.map((y) => Math.round(y * 10) / 10))].sort((a, b) => detourOf(a) - detourOf(b)).slice(0, 40);
	};
	// how cramped a track is (a roomy routing): the nearest track of another line beside it (across
	// columns it also crosses) or card, as near as a few spacings, costs what it is nearer than that
	const crampRange = CRAMP_SPACING_COUNT * spacing;
	const crampOf = (y, xA, xB) => {
		const xFrom = Math.min(xA, xB);
		const xTo = Math.max(xA, xB);
		let nearest = crampRange;
		for (const other of trackBesideListOf(xFrom, xTo)) nearest = Math.min(nearest, Math.abs(other - y));
		for (const rect of obstacleList) {
			if (xTo <= rect.x || xFrom >= rect.x + rect.width) continue;
			if (y < rect.y) nearest = Math.min(nearest, rect.y - y);
			else if (y > rect.y + rect.height) nearest = Math.min(nearest, y - rect.y - rect.height);
		}
		return CRAMP_COST * Math.max(0, crampRange - nearest);
	};
	// first: a way to weigh before the others (where the line stood, placed again): the others are
	// then left as soon as they cost as much
	const doubleWayList = function* (line, laneCount, trackListGet, first = null) {
		if (first) {
			const result = tryPlace(line, [{ x: first.laneSource.x, y: first.y }, { x: first.laneTarget.x, y: first.y }], costBestNow);
			if (Number.isFinite(result.cost)) result.cost += crampOf(first.y, first.laneSource.x, first.laneTarget.x);
			yield { ...first, result };
		}
		for (const laneSource of laneCandidateListOf(line.id, 'source').slice(0, laneCount)) {
			for (const laneTarget of laneCandidateListOf(line.id, 'target').slice(0, laneCount)) {
				for (const y of trackListGet(line, laneSource.x, laneTarget.x)) {
					const result = tryPlace(line, [{ x: laneSource.x, y }, { x: laneTarget.x, y }], costBestNow);
					if (isRoomy && Number.isFinite(result.cost)) result.cost += crampOf(y, laneSource.x, laneTarget.x);
					yield { laneSource, laneTarget, y, result };
				}
			}
		}
	};
	const doublePlace = (line, first = null) => {
		let best = pickBest(isRoomy ? doubleWayList(line, 4, trackRoomyListOf, first) : doubleWayList(line, 6, (...args) => trackListOf(...args).slice(0, 12)));
		// a roomy way still on another line: more lanes, and the nearest tracks, as without a spacing
		if (isRoomy && best.result.conflict > 0) {
			const other = pickBest(doubleWayList(line, 8, (...args) => trackListOf(...args).slice(0, 16)));
			if (other.result.conflict < best.result.conflict) best = other;
		}
		commit(line, best.result, [best.laneSource, best.laneTarget]);
		wayById.set(line.id, { laneSource: best.laneSource, laneTarget: best.laneTarget, y: best.y });
	};
	const wayById = new Map();
	const doublePlanList = planList.filter((item) => item.kind === 'double');
	for (const { line } of doublePlanList) doublePlace(line);
	// a roomy routing moves each track again knowing where all the others went, its lanes kept: a
	// line placed first had nothing beside it yet, and stands now in the middle of what came after it
	const trackMove = function* (line, way) {
		yield* doubleWayList(line, 0, () => [], way);
		for (const y of trackRoomyListOf(line, way.laneSource.x, way.laneTarget.x)) {
			const result = tryPlace(line, [{ x: way.laneSource.x, y }, { x: way.laneTarget.x, y }], costBestNow);
			if (Number.isFinite(result.cost)) result.cost += crampOf(y, way.laneSource.x, way.laneTarget.x);
			yield { ...way, y, result };
		}
	};
	// again until none moves (a few times at most): tracks side by side then stand evenly
	for (let sweep = 0; isRoomy && sweep < TRACK_SWEEP_MAX; sweep += 1) {
		let isMoved = false;
		for (const { line } of doublePlanList) {
			const way = wayById.get(line.id);
			if (way?.y === undefined) continue;
			release(line);
			const best = pickBest(trackMove(line, way));
			commit(line, best.result, [best.laneSource, best.laneTarget]);
			wayById.set(line.id, { laneSource: best.laneSource, laneTarget: best.laneTarget, y: best.y });
			if (Math.abs(best.y - way.y) > 0.5) isMoved = true;
		}
		if (!isMoved) break;
	}
	return { routeById, reportList, labelDistanceById };
}

function lineFinished(line, d) {
	return { id: line.id, d, sourceKey: line.sourceKey, targetKey: line.targetKey };
}

// what the line router needs of a diagram: its cards and its right-angled, attached lines.
// a line out of scope stays as it is and counts as something to keep off
export function diagramLineSceneGet(diagram, geometry, { connectionIdList } = {}) {
	const idSet = connectionIdList ? new Set(connectionIdList) : null;
	const rectList = (diagram.nodes ?? []).flatMap((node) => {
		const rect = geometry.rectOf(node.id);
		return rect ? [{ ...rect, id: node.id }] : [];
	});
	const lineList = [];
	const placedList = [];
	const reportList = [];
	for (const connection of diagram.connections ?? []) {
		const type = lineTypeOfConnection(diagram, connection);
		if (!routeTypeIsRightAngle(type)) continue;
		const source = connection.source?.nodeId ? geometry.endOf(connection, 'source') : null;
		const target = connection.target?.nodeId ? geometry.endOf(connection, 'target') : null;
		if (!source || !target) {
			reportList.push({ kind: 'skipped', connectionId: connection.id, message: `${connection.id}: it has a free end, or is not drawn` });
			continue;
		}
		const line = { id: connection.id, type, source, target, sourceNodeId: connection.source.nodeId, targetNodeId: connection.target.nodeId, sourceKey: endpointKeyOf(connection.source), targetKey: endpointKeyOf(connection.target) };
		if (idSet && !idSet.has(connection.id)) {
			const ends = { sourceX: source.x, sourceY: source.y, sourcePosition: source.side, targetX: target.x, targetY: target.y, targetPosition: target.side };
			placedList.push({ id: line.id, d: routeResolve(type, connection.route ?? null, ends).d, sourceKey: line.sourceKey, targetKey: line.targetKey });
		} else lineList.push(line);
	}
	return { rectList, lineList, placedList, reportList };
}

// where the labels of a diagram's lines go, once the lines are routed: lines of any type, the
// labels of lines out of scope staying as they are but counted as lines to keep off
// labelDistanceById: labels standing a distance along their line from where it leaves (a band of
// labels, diagramLinesRoute): not moved, kept clear of by the others
export function diagramLabelsPlace(diagram, geometry, routeById, { connectionIdList, labelDistanceById = {} } = {}) {
	const idSet = connectionIdList ? new Set(connectionIdList) : null;
	const rectList = (diagram.nodes ?? []).flatMap((node) => {
		const rect = geometry.rectOf(node.id);
		return rect && !rect.isBackground ? [{ ...rect, id: node.id }] : [];
	});
	const lineList = (diagram.connections ?? []).flatMap((connection) => {
		const source = connection.source?.nodeId ? geometry.endOf(connection, 'source') : null;
		const target = connection.target?.nodeId ? geometry.endOf(connection, 'target') : null;
		if (!source || !target) return [];
		const ends = { sourceX: source.x, sourceY: source.y, sourcePosition: source.side, targetX: target.x, targetY: target.y, targetPosition: target.side };
		const route = connection.id in routeById ? routeById[connection.id] : connection.route;
		const isPlaced = !idSet || idSet.has(connection.id);
		// a label whose position the author set stays where it is, the others keeping clear of it; a
		// distance this arrangement gives is kept; one written before is where the label starts from
		const label = connection.label;
		const fixed = label?.isPositionSet === true ? (label.distance !== undefined ? { distance: label.distance } : { positionFixed: label.position ?? 0.5 })
			: connection.id in labelDistanceById ? { distance: labelDistanceById[connection.id] }
				: label?.distance !== undefined ? { distanceWanted: label.distance } : {};
		return [{ id: connection.id, d: routeResolve(lineTypeOfConnection(diagram, connection), route ?? null, ends).d, text: isPlaced ? connection.label?.text : '', position: connection.label?.position, orientation: connection.label?.orientation ?? diagram.defaults?.connection?.label?.orientation, ...fixed }];
	});
	return labelPositionListPlace({ rectList, lineList });
}
