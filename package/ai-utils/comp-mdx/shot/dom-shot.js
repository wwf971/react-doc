// A picture of what a page draws (../../doc/README.md#a-picture-of-the-page): an element of the page
// as it stands now, whole or a part of it, as a data address a tool answers to a model
// (toolAnswerBuild) or a person puts into their message (ChatBoxStore.assetTake). For an app whose
// work is drawn as elements of the page (a document on its sheet, a form, a table); an app that
// draws from data of its own (a map, a diagram) makes its pictures from that data instead.
//
//   domShotCanvasBuild(element, { pixelRatio?, skipSelector?, backgroundColor? }) -> a promise of a canvas
//       the element drawn once, whole: every picture of it is cut from this canvas
//   domShotCut(canvas, { rect?, pixelRatio, sideMax?, widthAsked? }) -> { url, width, height, scale, rect }
//       a part of that canvas (rect: px of the element, from its left top; absent: all of it) as a
//       png, no side longer than sideMax
//   domShotSliceListGet(height, { width, sideMax?, countMax?, breakList? }) -> [{ y, height }]
//       a tall element as pieces a model reads each at full size, cut where it may be (breakList)
//   domShotBoxListGet(element, selector, idGet) -> [{ id, x, y, width, height }]
//       where things of the element stand in it (its parts, its cells), in px of the element
//   domShotBoxPlace(box, shot) -> the box in px of a picture cut by domShotCut, or null outside it
//
// The plain parts (the plan of a cut, the slices, a box placed) are pure; the canvas needs a browser.

// the longest side of a picture a model reads without making it smaller
export const DOM_SHOT_SIDE_MAX = 1568;
const PIXEL_RATIO_DEFAULT = 2;
const SCALE_MAX = 3;

const numberOf = (value, fallback) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

// a rect of the element kept inside it; one that leaves nothing of it is the whole element
export function domShotRectClamp(rect, width, height) {
	const whole = { x: 0, y: 0, width, height };
	if (!rect) return whole;
	const x = Math.min(Math.max(0, numberOf(rect.x, 0)), width);
	const y = Math.min(Math.max(0, numberOf(rect.y, 0)), height);
	const right = Math.min(width, Math.max(x, numberOf(rect.x, 0) + numberOf(rect.width, width)));
	const bottom = Math.min(height, Math.max(y, numberOf(rect.y, 0) + numberOf(rect.height, height)));
	if (right - x < 1 || bottom - y < 1) return whole;
	return { x, y, width: right - x, height: bottom - y };
}

// how a part is cut: the rect kept inside the element, and how many px of the picture a px of the
// element is (scale): as asked (widthAsked: the width of the picture), else as the canvas has it,
// never more than SCALE_MAX, and no side of the picture longer than sideMax
export function domShotPlanGet({ elementWidth, elementHeight, rect, pixelRatio = PIXEL_RATIO_DEFAULT, sideMax = DOM_SHOT_SIDE_MAX, widthAsked } = {}) {
	const part = domShotRectClamp(rect, elementWidth, elementHeight);
	let scale = widthAsked ? numberOf(widthAsked, part.width) / part.width : pixelRatio;
	scale = Math.min(scale, SCALE_MAX, sideMax / Math.max(part.width, part.height));
	return { rect: part, scale, width: Math.max(1, Math.round(part.width * scale)), height: Math.max(1, Math.round(part.height * scale)) };
}

// a tall element as pieces, top to bottom: each as wide as the element and no taller than a
// picture of that width may be at full size (sideMax), so its words stay as large as drawn.
// A piece ends where the element may be cut (breakList: the y of places between its parts), the
// last such place that still fills half the piece; else where the piece is full. No more than
// countMax pieces: the rest of a longer element is left out, and said (isCut on the last)
export function domShotSliceListGet(height, { width, sideMax = DOM_SHOT_SIDE_MAX, pixelRatio = PIXEL_RATIO_DEFAULT, countMax = 4, breakList = [] } = {}) {
	const scale = Math.min(pixelRatio, SCALE_MAX, sideMax / Math.max(1, width));
	const pieceMax = Math.max(40, Math.floor(sideMax / scale));
	const breakSorted = [...new Set(breakList.map(Number).filter((y) => Number.isFinite(y) && y > 0 && y < height))].sort((a, b) => a - b);
	const sliceList = [];
	let y = 0;
	while (y < height - 0.5 && sliceList.length < countMax) {
		let end = Math.min(height, y + pieceMax);
		if (end < height) {
			const at = breakSorted.filter((one) => one > y + pieceMax / 2 && one <= end).pop();
			if (at !== undefined) end = at;
		}
		sliceList.push({ y, height: end - y });
		y = end;
	}
	if (y < height - 0.5 && sliceList.length > 0) sliceList[sliceList.length - 1].isCut = true;
	return sliceList;
}

// a box of the element (px of the element) as it stands in a picture cut of it (px of the picture);
// null when none of it is in the picture
export function domShotBoxPlace(box, shot) {
	const left = Math.max(box.x, shot.rect.x);
	const top = Math.max(box.y, shot.rect.y);
	const right = Math.min(box.x + box.width, shot.rect.x + shot.rect.width);
	const bottom = Math.min(box.y + box.height, shot.rect.y + shot.rect.height);
	if (right - left < 1 || bottom - top < 1) return null;
	const round = (value) => Math.round(value * shot.scale);
	return { x: round(left - shot.rect.x), y: round(top - shot.rect.y), width: round(right - left), height: round(bottom - top) };
}

// ---------- in a browser ----------

// px of the element's own box per px of the window: 1 unless something scales the element
function elementRatioGet(element) {
	const drawn = element.getBoundingClientRect();
	return { x: drawn.width > 0 ? element.offsetWidth / drawn.width : 1, y: drawn.height > 0 ? element.offsetHeight / drawn.height : 1, drawn };
}

// where the things of an element stand in it: those matching selector, each named by idGet(node)
// (one without a name left out), in px of the element's own box from its left top
export function domShotBoxListGet(element, selector, idGet) {
	if (!element) return [];
	const ratio = elementRatioGet(element);
	const boxList = [];
	for (const node of element.querySelectorAll(selector)) {
		const id = idGet(node);
		if (id === undefined || id === null || id === '') continue;
		const rect = node.getBoundingClientRect();
		if (rect.width <= 0 || rect.height <= 0) continue;
		boxList.push({ id: String(id), x: (rect.left - ratio.drawn.left) * ratio.x, y: (rect.top - ratio.drawn.top) * ratio.y, width: rect.width * ratio.x, height: rect.height * ratio.y });
	}
	return boxList;
}

// a rect of the window (client px) as a rect of the element (px of its own box), kept inside it;
// null when none of the element is under it
export function domShotRectOfClient(element, clientRect) {
	if (!element || !clientRect) return null;
	const ratio = elementRatioGet(element);
	const left = Math.max(clientRect.left, ratio.drawn.left);
	const top = Math.max(clientRect.top, ratio.drawn.top);
	const right = Math.min(clientRect.right, ratio.drawn.right);
	const bottom = Math.min(clientRect.bottom, ratio.drawn.bottom);
	if (right - left < 1 || bottom - top < 1) return null;
	return { x: (left - ratio.drawn.left) * ratio.x, y: (top - ratio.drawn.top) * ratio.y, width: (right - left) * ratio.x, height: (bottom - top) * ratio.y };
}

// the element drawn once, whole, on a canvas (html-to-image, loaded when a picture is first taken):
// its styles as the page computed them, its pictures with it. What only the person at the page
// needs (handles, buttons of a row, a menu) is left out by skipSelector. A picture the page may
// not read (another origin without leave) is drawn as an empty box, never a failure of the whole
export async function domShotCanvasBuild(element, { pixelRatio = PIXEL_RATIO_DEFAULT, skipSelector = '', backgroundColor = '#ffffff' } = {}) {
	if (!element) throw new Error('nothing is drawn to take a picture of');
	const { toCanvas } = await import('html-to-image');
	const width = element.offsetWidth;
	const height = element.offsetHeight;
	if (width < 1 || height < 1) throw new Error('what a picture is taken of has no size yet');
	// a canvas has a largest size: a very long element is drawn less dense
	const ratio = Math.min(pixelRatio, 16000 / Math.max(width, height));
	const canvas = await toCanvas(element, {
		pixelRatio: ratio,
		backgroundColor,
		width,
		height,
		// the element as it stands in its own box, wherever the page scrolled or moved it
		style: { margin: '0', transform: 'none' },
		filter: skipSelector ? (node) => !(node instanceof Element && node.matches(skipSelector)) : undefined,
		imagePlaceholder: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
	});
	return { canvas, pixelRatio: canvas.width / width, width, height };
}

// a part of a canvas of domShotCanvasBuild as a png: { url, width, height, scale, rect }
//   drawn   what domShotCanvasBuild answered
//   rect    px of the element; absent: all of it
export function domShotCut(drawn, { rect, sideMax = DOM_SHOT_SIDE_MAX, widthAsked } = {}) {
	const plan = domShotPlanGet({ elementWidth: drawn.width, elementHeight: drawn.height, rect, pixelRatio: drawn.pixelRatio, sideMax, widthAsked });
	const out = document.createElement('canvas');
	out.width = plan.width;
	out.height = plan.height;
	const context = out.getContext('2d');
	context.imageSmoothingQuality = 'high';
	context.drawImage(drawn.canvas, plan.rect.x * drawn.pixelRatio, plan.rect.y * drawn.pixelRatio, plan.rect.width * drawn.pixelRatio, plan.rect.height * drawn.pixelRatio, 0, 0, plan.width, plan.height);
	return { url: out.toDataURL('image/png'), width: plan.width, height: plan.height, scale: plan.scale, rect: plan.rect };
}

// a data address of a picture as a file a message carries (ChatBoxStore.assetTake)
export function domShotFileGet(url, name) {
	const [head, body] = String(url).split(',');
	const mime = /^data:([^;]+)/.exec(head)?.[1] ?? 'image/png';
	const text = atob(body ?? '');
	const bytes = new Uint8Array(text.length);
	for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index);
	return new File([bytes], name, { type: mime });
}
