// An image (CardImage.jsx, card-diagram-impl.md#an-image): a picture drawn to the size of its node, kept
// whole (contained), such as the official icon of a product beside the name of what it holds. Its picture is
// data of its own (a data: url of an SVG or a PNG, written by a generator), or a url the page can reach; a
// workbook drawn from the same figure inserts the same picture.
//
//   src      the picture: data:image/…, https://…, or a path of the page
//   alt?     what it shows, said to a screen reader and under the pointer
export function cardImageNormalize(data) {
	if (typeof data.src !== 'string' || !data.src.trim()) throw new Error('An image needs src: the picture (a data: url, an https url or a path).');
	if (/^\s*(javascript|vbscript):/i.test(data.src)) throw new Error('The src of an image is a picture, never a script.');
	if (/^data:/i.test(data.src) && !/^data:image\//i.test(data.src)) throw new Error('A data: url of an image is of an image (data:image/…).');
	if (data.alt !== undefined && typeof data.alt !== 'string') throw new Error('What an image shows (alt) is a text.');
	return data;
}

export function cardImageSearchMatch(node, helper) {
	const alt = node.data?.alt;
	return typeof alt === 'string' && helper.test(alt) ? { partList: [], childList: [], isWhole: true } : null;
}
