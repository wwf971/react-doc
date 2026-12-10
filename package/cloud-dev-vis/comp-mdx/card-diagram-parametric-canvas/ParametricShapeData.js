import { cardIconTextStrip } from '../card-diagram/CardIconTokenData.js';

// The kinds the parametric canvas draws with (card-diagram-parametric-canvas.md#drawing-kinds): a
// shape and a text. Pure: their data read, the outline of a shape, what a search finds.
//
//   shape   { shape: rect | rounded | ellipse | diamond | triangle | hexagon | parallelogram | stored-data,
//             text?, textSize?: s | m | l, strokeWidth?, isDashed?, dashLength?, radius?, sideList?,
//             pointList?, isOutlineOpen? }
//           stored-data is a flowchart's file: its left side bulging out, its right side bowed in, each
//           half an ellipse a sixth of its width deep (shapePathOf)
//           a dashed rectangle may say how long its dashes are (dashLength, px: dash and gap alike)
//           a rectangle (rect, rounded) may say its corner radius in px (radius, 0: square) and which of
//           its sides are edged (sideList: top, right, bottom, left; absent: every side), so that bands
//           and dividers stand flush in a box drawn of shapes
//           a polygon (diamond, triangle, hexagon, parallelogram) may give its own corners (pointList:
//           [x, y] in its box of 100 × 100, at least three), drawn in the place of its kind's: a triangle
//           of any form, such as a callout widening from a point onto a card. isOutlineOpen edges it
//           from its first corner to its last and leaves the side back to the first unedged: the side
//           that lies on what it opens onto, where its fill (that card's color) covers the card's edge
//           drawn to the size of its node; filled and edged by the style of the node (style.fill,
//           style.stroke: DiagramNodeStyle.js), the words in its middle
//   text    { text, textSize?: s | m | l | xl, weight?: normal | bold, align?: left | center | right, tone? }
//           words standing by themselves; their box by the size mode of the node (fit: as wide as
//           they are; wrap: a width they wrap at; DiagramNodeResize.js); style.fill puts a color behind them
//
// The words of both are a text of the cell editing kit: an icon is a token among them ({{icon:NAME}}).
export const SHAPE_LIST = ['rect', 'rounded', 'ellipse', 'diamond', 'triangle', 'hexagon', 'parallelogram', 'stored-data'];
export const SHAPE_LABEL = { rect: 'Rectangle', rounded: 'Rounded rectangle', ellipse: 'Ellipse', diamond: 'Diamond', triangle: 'Triangle', hexagon: 'Hexagon', parallelogram: 'Parallelogram', 'stored-data': 'Stored data (file)' };
export const TEXT_SIZE_LIST = ['s', 'm', 'l', 'xl'];
export const TEXT_SIZE_LABEL = { s: 'Small', m: 'Medium', l: 'Large', xl: 'Title' };
const TEXT_TONE_LIST = ['', 'slate', 'blue', 'teal', 'green', 'amber', 'red', 'violet'];
export const STROKE_WIDTH_MAX = 12;
export const RADIUS_MAX = 64;
export const DASH_LENGTH_MAX = 64;
export const SIDE_LIST = ['top', 'right', 'bottom', 'left'];

export function shapeNormalize(data) {
	if (!SHAPE_LIST.includes(data.shape)) throw new Error(`A shape is one of ${SHAPE_LIST.join(', ')} (shape).`);
	if (data.text !== undefined && typeof data.text !== 'string') throw new Error('The words of a shape are a text.');
	if (data.textSize !== undefined && !TEXT_SIZE_LIST.includes(data.textSize)) throw new Error(`The size of the words of a shape is one of ${TEXT_SIZE_LIST.join(', ')}.`);
	if (data.strokeWidth !== undefined && !(Number.isFinite(data.strokeWidth) && data.strokeWidth >= 0 && data.strokeWidth <= STROKE_WIDTH_MAX)) throw new Error(`The edge of a shape is 0 to ${STROKE_WIDTH_MAX} wide (strokeWidth).`);
	if (data.isDashed !== undefined && typeof data.isDashed !== 'boolean') throw new Error('isDashed of a shape is true or false.');
	if (data.dashLength !== undefined && !(Number.isFinite(data.dashLength) && data.dashLength >= 1 && data.dashLength <= DASH_LENGTH_MAX)) throw new Error(`The dashes of a shape are 1 to ${DASH_LENGTH_MAX} long (dashLength).`);
	if (data.radius !== undefined && !(Number.isFinite(data.radius) && data.radius >= 0 && data.radius <= RADIUS_MAX)) throw new Error(`The corner radius of a shape is 0 to ${RADIUS_MAX} (radius).`);
	if (data.sideList !== undefined && !(Array.isArray(data.sideList) && data.sideList.every((side) => SIDE_LIST.includes(side)))) throw new Error(`The edged sides of a shape are some of ${SIDE_LIST.join(', ')} (sideList).`);
	if (data.pointList !== undefined) {
		if (!shapePointListOf(data.shape)) throw new Error(`Only a polygon (${SHAPE_POLYGON_LIST.join(', ')}) gives its own corners (pointList).`);
		const isCorner = (point) => Array.isArray(point) && point.length === 2 && point.every((value) => Number.isFinite(value) && value >= 0 && value <= 100);
		if (!(Array.isArray(data.pointList) && data.pointList.length >= 3 && data.pointList.every(isCorner))) throw new Error('The corners of a shape are three or more [x, y], each 0 to 100 of its box (pointList).');
	}
	if (data.isOutlineOpen !== undefined && typeof data.isOutlineOpen !== 'boolean') throw new Error('isOutlineOpen of a shape is true or false.');
	if (data.isOutlineOpen && !shapePointListOf(data.shape)) throw new Error(`Only a polygon (${SHAPE_POLYGON_LIST.join(', ')}) leaves a side of its outline open (isOutlineOpen).`);
	return data;
}

export function textNodeNormalize(data) {
	if (typeof data.text !== 'string') throw new Error('A text node needs its words (text).');
	if (data.textSize !== undefined && !TEXT_SIZE_LIST.includes(data.textSize)) throw new Error(`The size of a text is one of ${TEXT_SIZE_LIST.join(', ')}.`);
	if (data.weight !== undefined && !['normal', 'bold'].includes(data.weight)) throw new Error('The weight of a text is normal or bold.');
	if (data.align !== undefined && !['left', 'center', 'right'].includes(data.align)) throw new Error('A text is aligned left, center or right.');
	if (data.tone !== undefined && !TEXT_TONE_LIST.includes(data.tone)) throw new Error(`The tone of a text is one of ${TEXT_TONE_LIST.filter(Boolean).join(', ')}.`);
	if (data.font !== undefined && !TEXT_FONT_LIST.includes(data.font)) throw new Error(`The font of a text is one of ${TEXT_FONT_LIST.join(', ')}.`);
	return data;
}

// the face of a text: the page's (sans), or mono for words that are code (a line of a file, a key and its value)
export const TEXT_FONT_LIST = ['sans', 'mono'];

// the outline of a shape in a box of 100 × 100 (an SVG drawn without keeping its aspect): the points
// of a polygon, or null for a shape drawn otherwise (a rectangle, an ellipse)
export function shapePointListOf(shape) {
	switch (shape) {
		case 'diamond': return [[50, 0], [100, 50], [50, 100], [0, 50]];
		case 'triangle': return [[50, 0], [100, 100], [0, 100]];
		case 'hexagon': return [[25, 0], [75, 0], [100, 50], [75, 100], [25, 100], [0, 50]];
		case 'parallelogram': return [[20, 0], [100, 0], [80, 100], [0, 100]];
		default: return null;
	}
}
const SHAPE_POLYGON_LIST = SHAPE_LIST.filter((shape) => shapePointListOf(shape));

// the corners a shape is drawn with: its own (pointList), else its kind's; null for a shape drawn
// otherwise
export function shapeCornerListOf(data) {
	const pointList = shapePointListOf(data?.shape);
	return pointList ? (data.pointList ?? pointList) : null;
}

// the outline of a shape node, for whoever needs the shape of its boundary (the reference points of
// the parametric canvas: an ellipse offers directions, a polygon its corners): a round shape, a
// polygon with its corners as fractions of its box, else a box
// the outline of a shape drawn with curves in a box of 100 × 100 (an SVG path drawn without keeping its
// aspect), or null for a shape drawn otherwise. stored-data: its top and bottom straight, its left side
// half an ellipse bulging out, its right side half an ellipse bowed in, each a sixth of its width deep
const STORED_DATA_DEPTH = Number((100 / 6).toFixed(4));
export function shapePathOf(shape) {
	if (shape !== 'stored-data') return null;
	const depth = STORED_DATA_DEPTH;
	return `M ${depth} 0 L 100 0 A ${depth} 50 0 0 0 100 100 L ${depth} 100 A ${depth} 50 0 0 1 ${depth} 0 Z`;
}

export function shapeOutlineOf(node) {
	const shape = node?.data?.shape;
	if (shape === 'ellipse') return { kind: 'ellipse' };
	// a file: its corners and the two points of its sides furthest out and furthest in
	if (shape === 'stored-data') return { kind: 'polygon', pointList: [[1 / 6, 0], [1, 0], [5 / 6, 0.5], [1, 1], [1 / 6, 1], [0, 0.5]] };
	const pointList = shapeCornerListOf(node?.data);
	return pointList ? { kind: 'polygon', pointList: pointList.map(point => [point[0] / 100, point[1] / 100]) } : { kind: 'rect' };
}

// what a search finds in a shape or a text: its words, never its icons
export function shapeTextSearchMatch(node, helper) {
	return helper.test(cardIconTextStrip(node.data?.text ?? '')) ? { partList: [], childList: [], isWhole: true } : null;
}

export const shapePropertyList = [
	{ id: 'shape', label: 'Shape', kind: 'enum', values: SHAPE_LIST, valueLabels: SHAPE_LABEL },
	{ id: 'textSize', label: 'Words', kind: 'enum', valueDefault: 'm', values: TEXT_SIZE_LIST.slice(0, 3), valueLabels: TEXT_SIZE_LABEL },
	{ id: 'strokeWidth', label: 'Edge width', kind: 'number', valueDefault: 1.5, min: 0, max: STROKE_WIDTH_MAX, step: 0.5 },
	{ id: 'isDashed', label: 'Dashed edge', kind: 'bool' },
	{ id: 'dashLength', label: 'Dash length', kind: 'number', min: 1, max: DASH_LENGTH_MAX, step: 1 },
	{ id: 'radius', label: 'Corner radius', kind: 'number', min: 0, max: RADIUS_MAX, step: 1 },
];

export const textNodePropertyList = [
	{ id: 'textSize', label: 'Size', kind: 'enum', valueDefault: 'm', values: TEXT_SIZE_LIST, valueLabels: TEXT_SIZE_LABEL },
	{ id: 'weight', label: 'Weight', kind: 'enum', valueDefault: 'normal', values: ['normal', 'bold'], valueLabels: { normal: 'Normal', bold: 'Bold' } },
	{ id: 'align', label: 'Align', kind: 'enum', valueDefault: 'left', values: ['left', 'center', 'right'], valueLabels: { left: 'Left', center: 'Center', right: 'Right' } },
	{ id: 'font', label: 'Font', kind: 'enum', valueDefault: 'sans', values: TEXT_FONT_LIST, valueLabels: { sans: 'Of the page', mono: 'Code (monospace)' } },
	{ id: 'tone', label: 'Color', kind: 'enum', valueDefault: '', values: TEXT_TONE_LIST, valueLabels: { '': 'Of the page', slate: 'Slate', blue: 'Blue', teal: 'Teal', green: 'Green', amber: 'Amber', red: 'Red', violet: 'Violet' } },
];
