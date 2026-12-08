// The callout (CardSheetCallout.jsx, card-diagram-impl.md#the-callout): a box with a pointer to a point,
// as a spreadsheet draws one, so a figure drawn with it is the same shape in a workbook: Excel's rounded
// rectangular callout (角丸四角形吹き出し; DrawingML wedgeRoundRectCallout, wedgeRectCallout when square).
// Its outline is one path, box and pointer together, so the pointer opens out of the box with no seam.
// The pointer is that shape's: it leaves the side facing the point (top or bottom when the point lies
// more above or below than beside the box, measured as parts of its height and width), its base a
// quarter of that side, from 2/12 to 5/12 of it when the point is before the middle, else from 7/12 to
// 10/12. It knows nothing of what it explains: what stands in it is other nodes over it, or its words.
//
//   tip            { x, y }: the point it points at, from the top left of its node (px); outside the box
//   radius?        its corners in px (0: square), RADIUS_DEFAULT
//   text?          words in it, at its top left, wrapped at its width
//   textSize?      s | m | l
//   strokeWidth?   its edge (1)
//   its fill and its edge are the style of the node (style.fill, style.stroke)
//
// cardSheetCalloutGeometry answers the outline (path, in the px of the box) and what a workbook sets to
// draw the same shape (adjustList: the shape's Adjustments, the point from the middle as parts of the
// width and of the height, the radius as a part of the shorter side).
export const CARD_SHEET_CALLOUT_RADIUS_DEFAULT = 4;
export const CARD_SHEET_CALLOUT_TEXT_SIZE_LIST = ['s', 'm', 'l'];
const round = (value) => Math.round(value * 1000) / 1000;

export function cardSheetCalloutNormalize(data) {
	const tip = data.tip;
	if (!tip || typeof tip !== 'object' || !Number.isFinite(tip.x) || !Number.isFinite(tip.y)) throw new Error('A callout needs tip: { x, y }, the point it points at, from the top left of its node.');
	if (data.radius !== undefined && !(Number.isFinite(data.radius) && data.radius >= 0)) throw new Error('The corners of a callout are 0 or more px (radius).');
	if (data.strokeWidth !== undefined && !(Number.isFinite(data.strokeWidth) && data.strokeWidth >= 0 && data.strokeWidth <= 12)) throw new Error('The edge of a callout is 0 to 12 wide (strokeWidth).');
	if (data.text !== undefined && typeof data.text !== 'string') throw new Error('The words of a callout are a text.');
	if (data.textSize !== undefined && !CARD_SHEET_CALLOUT_TEXT_SIZE_LIST.includes(data.textSize)) throw new Error(`The words of a callout are of size ${CARD_SHEET_CALLOUT_TEXT_SIZE_LIST.join(', ')}.`);
	return data;
}

// the outline of a callout of a size pointing at tip (from its top left), DrawingML's geometry
export function cardSheetCalloutGeometry({ width, height, tip, radius = CARD_SHEET_CALLOUT_RADIUS_DEFAULT }) {
	const w = Math.max(1, width);
	const h = Math.max(1, height);
	const dxPos = tip.x - w / 2;
	const dyPos = tip.y - h / 2;
	// the point lies more above or below the box than beside it: the pointer is on the top or the bottom
	const isVertical = Math.abs(dyPos) - Math.abs((dxPos * h) / w) > 0;
	const x1 = (w * (dxPos > 0 ? 7 : 2)) / 12;
	const x2 = (w * (dxPos > 0 ? 10 : 5)) / 12;
	const y1 = (h * (dyPos > 0 ? 7 : 2)) / 12;
	const y2 = (h * (dyPos > 0 ? 10 : 5)) / 12;
	const side = isVertical ? (dyPos > 0 ? 'bottom' : 'top') : (dxPos > 0 ? 'right' : 'left');
	const u = Math.min(Math.max(0, radius), Math.min(w, h) / 2);
	const at = (x, y) => `${round(x)} ${round(y)}`;
	const corner = (x, y) => (u > 0 ? ` A ${round(u)} ${round(u)} 0 0 1 ${at(x, y)}` : ` L ${at(x, y)}`);
	// clockwise from the top left: each side straight, with the pointer in the middle of the one facing it
	let path = `M ${at(0, u)}${corner(u, 0)}`;
	path += side === 'top' ? ` L ${at(x1, 0)} L ${at(tip.x, tip.y)} L ${at(x2, 0)}` : '';
	path += ` L ${at(w - u, 0)}${corner(w, u)}`;
	path += side === 'right' ? ` L ${at(w, y1)} L ${at(tip.x, tip.y)} L ${at(w, y2)}` : '';
	path += ` L ${at(w, h - u)}${corner(w - u, h)}`;
	path += side === 'bottom' ? ` L ${at(x2, h)} L ${at(tip.x, tip.y)} L ${at(x1, h)}` : '';
	path += ` L ${at(u, h)}${corner(0, h - u)}`;
	path += side === 'left' ? ` L ${at(0, y2)} L ${at(tip.x, tip.y)} L ${at(0, y1)}` : '';
	path += ' Z';
	const baseList = { top: [[x1, 0], [x2, 0]], bottom: [[x1, h], [x2, h]], left: [[0, y1], [0, y2]], right: [[w, y1], [w, y2]] }[side];
	return { side, baseList, path, adjustList: [round(dxPos / w), round(dyPos / h), round(u / Math.min(w, h))] };
}

// where a figure puts a callout so its pointer stands where it wants: the top (or the left) of a box of
// a size whose pointer leaves its side at the middle of its base exactly over (or beside) the point
// along: the x (top, bottom) or the y (left, right) the base is centered on
export function cardSheetCalloutBaseMiddleOf(length, isAfterMiddle) {
	return (length * (isAfterMiddle ? 8.5 : 3.5)) / 12;
}

export function cardSheetCalloutSearchMatch(node, helper) {
	const text = node.data?.text;
	return typeof text === 'string' && helper.test(text) ? { partList: [], childList: [], isWhole: true } : null;
}
